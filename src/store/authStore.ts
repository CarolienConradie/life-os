import type { Session } from '@supabase/supabase-js';
import { create } from 'zustand';

import { DEMO_USER_ID } from '@/constants/demo';
import { authService } from '@/services/authService';
import { useConflictLog } from '@/services/conflictLog';
import { notifications } from '@/services/notifications';
import { setUser as setSentryUser } from '@/services/sentry';
import { cache, StorageKeys } from '@/services/storage';
import { syncEngine } from '@/services/syncEngine';
import { clearSyncLedger } from '@/services/syncLedger';
import { useSyncQueue } from '@/services/syncQueue';
import type { CustomCategories, UserProfile } from '@/types';

import {
  registerCustomCategoriesSync,
  registerReminderPrefsSync,
  registerTaskViewsSync,
  useSettingsStore,
} from './settingsStore';

export type AuthStatus = 'initializing' | 'unauthenticated' | 'authenticated';

interface AuthState {
  status: AuthStatus;
  session: Session | null;
  profile: UserProfile | null;
  isConfigured: boolean;
  error: string | null;
  busy: boolean;

  initialize: () => Promise<void>;
  /** Internal: resolve profile for a session and flip status to authenticated. */
  hydrateFromSession: (session: Session) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  completeOnboarding: (patch: Partial<UserProfile>) => Promise<void>;
  clearError: () => void;
}

/**
 * How long a cold start waits for a session before opening from the cached
 * profile. With no network, supabase-js retries an expired token's refresh for
 * about 25 seconds before giving up — too long to hold the splash screen over
 * data that is already on the device.
 */
const SESSION_WAIT_MS = 3_000;

let unsubscribeAuth: (() => void) | null = null;

/**
 * How to leave the demo: set by `activateDemo` on the way in, null outside it.
 * The demo knows what it seeded; auth importing every store it seeds would
 * close a loop through `currentUser`.
 */
let demoExit: (() => void) | null = null;

/** Called by `activateDemo` with what leaving it has to undo. */
export function registerDemoExit(exit: () => void) {
  demoExit = exit;
}

function leaveDemo() {
  const exit = demoExit;
  demoExit = null;
  exit?.();
}

/** Every slice the demo seeds: what it can have left on a device. */
const DEMO_SLICES = [
  StorageKeys.tasks,
  StorageKeys.habits,
  StorageKeys.routines,
  StorageKeys.morning,
  StorageKeys.reflections,
  StorageKeys.moodCheckIns,
  StorageKeys.dailyState,
  StorageKeys.dayContext,
  StorageKeys.ritualSkips,
  StorageKeys.appDays,
  StorageKeys.events,
];

const isDemoRow = (row: unknown) =>
  typeof row === 'object' && row !== null && 'userId' in row && row.userId === DEMO_USER_ID;

/**
 * Removes what the demo left on this device, if it left anything.
 *
 * Builds before the demo kept to memory wrote its stores to the cache on every
 * change, and closing the app part-way through it left them there for the next
 * account to sign in — which uploaded them as its own. Its rows are the ones
 * carrying its id. Only on a device no account is signed into: on one that is,
 * anything of the demo's has been through that account's sync already.
 */
async function clearWhatTheDemoLeft() {
  const profile = await cache.get<UserProfile>(StorageKeys.profile);
  if (profile && profile.id !== DEMO_USER_ID) return;
  const slices = await Promise.all(DEMO_SLICES.map((key) => cache.get<unknown>(key)));
  const left =
    profile?.id === DEMO_USER_ID ||
    slices.some((rows) => Array.isArray(rows) && rows.some(isDemoRow));
  if (!left) return;
  await Promise.all([StorageKeys.profile, ...DEMO_SLICES].map((key) => cache.remove(key)));
}

/**
 * Auth is the spine of the app: it owns the session + profile and drives which
 * navigator the user sees. Profile is cached locally so the dashboard can paint
 * instantly on cold start while the network catches up.
 */
export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'initializing',
  session: null,
  profile: null,
  isConfigured: authService.isConfigured(),
  error: null,
  busy: false,

  async initialize() {
    await clearWhatTheDemoLeft();
    // Paint from cache first.
    const cached = await cache.get<UserProfile>(StorageKeys.profile);
    if (cached) set({ profile: cached });

    if (!authService.isConfigured()) {
      // No backend wired up yet — sit on the auth screen, which explains how to
      // connect Supabase. Cached profile (if any) is still available.
      set({ status: 'unauthenticated' });
      return;
    }

    // Subscribe before asking for the session. Opened offline, the app learns
    // that the connection is back when supabase-js finally refreshes the token
    // and reports it here — that event is what hands over to the real session.
    unsubscribeAuth?.();
    unsubscribeAuth = authService.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        set({ status: 'unauthenticated', session: null, profile: null });
        void cache.remove(StorageKeys.profile);
        return;
      }
      // No session without a sign-out is what supabase-js reports while it
      // cannot refresh offline. Treating it as a sign-out locked people out of
      // their own device's data, and deleted the profile that let them back in.
      if (!session) return;
      if (session.user.id !== get().session?.user.id) {
        void get().hydrateFromSession(session);
      } else {
        set({ session });
      }
    });

    // A signed-in account (the demo is never one) whose session is out of reach.
    const account = cached && cached.id !== DEMO_USER_ID ? cached : null;
    // The device's settings are its: those saved before they recorded an
    // account would otherwise go to whoever signs in next, should its session
    // have ended while the app was closed.
    if (account) useSettingsStore.getState().claimFor(account.id);
    const openOffline = () => {
      if (!account || get().status !== 'initializing') return;
      syncEngine.start(account.id);
      set({ status: 'authenticated', session: null, profile: account });
    };
    const waiting = account ? setTimeout(openOffline, SESSION_WAIT_MS) : null;

    try {
      const { session, offline } = await authService.getSession();
      if (session) await get().hydrateFromSession(session);
      else if (offline && account) openOffline();
      else set({ status: 'unauthenticated', session: null });
    } catch {
      if (account) openOffline();
      else set({ status: 'unauthenticated' });
    } finally {
      if (waiting) clearTimeout(waiting);
    }
  },

  async hydrateFromSession(session: Session) {
    const email = session.user.email ?? '';
    const displayName = (session.user.user_metadata?.display_name as string) ?? '';
    // A real account taking over from the demo: what it seeded goes and
    // settings go back to what they were before it, so neither the loads nor
    // the merges below can carry the demo's to it — nor can the fallback to
    // the profile in memory, should the fetch below fail.
    if (demoExit) {
      leaveDemo();
      set({ profile: null });
    }
    // And from another account, signed out of in another tab or by the server:
    // its settings are still here. Before the fetch, which can fail, because
    // the next settings change pushes them all to this account.
    useSettingsStore.getState().claimFor(session.user.id);
    // Before the profile fetch, not after it: offline that fetch fails, and the
    // engine is what loads the queue, drains it and listens for other devices.
    setSentryUser({ id: session.user.id, email });
    syncEngine.start(session.user.id);
    try {
      const profile = await authService.ensureProfile(session.user.id, email, displayName);
      await cache.set(StorageKeys.profile, profile);
      set({ status: 'authenticated', session, profile });
      // Categories live on the account: fold in anything created on another
      // device before any screen resolves a category id to a label.
      useSettingsStore
        .getState()
        .mergeRemoteCustomCategories(
          profile.customCategories ?? { task: [], habit: [], routine: [] },
        );
      // And reminders, so every device plans the same ones (see ReminderPrefs).
      useSettingsStore.getState().mergeRemoteReminderPrefs(profile.reminderPrefs);
      // And saved task views, so one saved on the laptop is on the phone (0070).
      useSettingsStore.getState().mergeRemoteTaskViews(profile.taskViews);
    } catch (err) {
      // Offline or transient: trust the cached profile if we have one.
      const cached = get().profile;
      set({
        status: 'authenticated',
        session,
        profile: cached,
        error: cached ? null : (err as Error).message,
      });
    }
  },

  async signIn(email, password) {
    set({ busy: true, error: null });
    try {
      const session = await authService.signIn(email.trim(), password);
      await get().hydrateFromSession(session);
    } catch (err) {
      set({ error: (err as Error).message });
      throw err;
    } finally {
      set({ busy: false });
    }
  },

  async signUp(email, password, displayName) {
    set({ busy: true, error: null });
    try {
      const session = await authService.signUp(email.trim(), password, displayName.trim());
      if (session) {
        await get().hydrateFromSession(session);
      } else {
        // Email confirmation required — bounce back to sign-in.
        set({ status: 'unauthenticated' });
      }
    } catch (err) {
      set({ error: (err as Error).message });
      throw err;
    } finally {
      set({ busy: false });
    }
  },

  async signOut() {
    const leavingDemo = demoExit !== null;
    set({ busy: true });
    try {
      await authService.signOut();
    } catch (err) {
      // The local sign-out below still happens; the screen that called this
      // has nothing useful to do with a rejection.
      set({ error: (err as Error).message });
    } finally {
      void notifications.cancelAll();
      const uid = get().session?.user.id ?? get().profile?.id ?? null;
      syncEngine.stop();
      if (uid) {
        useSyncQueue.getState().clearForUser(uid);
        // Sign-out clears this device. A conflict holds a copy of what the
        // user wrote, so it goes with the rest of their data rather than
        // waiting on the next account to see it.
        useConflictLog.getState().clearForUser(uid);
      }
      clearSyncLedger();
      // Leaving the demo keeps the device's settings, which were never the
      // demo's to clear (enterDemo). What it seeded lived in memory only, and is
      // emptied there: the next account's loads read whatever memory still
      // held as rows of its own. Leaving an account clears its settings, from
      // memory as well, so the next account signed into in this tab is not
      // sent them.
      await cache.clearAll(leavingDemo ? [StorageKeys.settings] : []);
      if (leavingDemo) leaveDemo();
      else useSettingsStore.getState().clearForSignOut();
      setSentryUser(null);
      set({ status: 'unauthenticated', session: null, profile: null, busy: false });
    }
  },

  async updateProfile(patch) {
    const { session, profile } = get();
    const optimistic = profile ? { ...profile, ...patch } : profile;
    set({ profile: optimistic });
    if (optimistic) await cache.set(StorageKeys.profile, optimistic);

    if (!session || !authService.isConfigured()) return;
    try {
      const saved = await authService.updateProfile(session.user.id, patch);
      set({ profile: saved });
      await cache.set(StorageKeys.profile, saved);
    } catch (err) {
      set({ error: (err as Error).message });
    }
  },

  async completeOnboarding(patch) {
    await get().updateProfile({ ...patch, onboardingComplete: true });
  },

  clearError() {
    set({ error: null });
  },
}));

// Settings owns the categories; the profile is how they travel between devices.
// `updateProfile` already writes through to cache and swallows network failure,
// and the next sign-in re-merges, so a dropped push is self-healing.
registerCustomCategoriesSync((categories: CustomCategories) => {
  if (!useAuthStore.getState().session) return;
  void useAuthStore.getState().updateProfile({ customCategories: categories });
});

registerTaskViewsSync((taskViews) => {
  if (!useAuthStore.getState().session) return;
  void useAuthStore.getState().updateProfile({
    taskViews: taskViews as unknown as NonNullable<UserProfile['taskViews']>,
  });
});

registerReminderPrefsSync((prefs) => {
  if (!useAuthStore.getState().session) return;
  void useAuthStore
    .getState()
    .updateProfile({ reminderPrefs: prefs as unknown as Record<string, unknown> });
});
