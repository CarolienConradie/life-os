import type { Session } from '@supabase/supabase-js';
import { create } from 'zustand';

import { authService } from '@/services/authService';
import { notifications } from '@/services/notifications';
import { setUser as setSentryUser } from '@/services/sentry';
import { cache, StorageKeys } from '@/services/storage';
import { syncEngine } from '@/services/syncEngine';
import { clearSyncLedger } from '@/services/syncLedger';
import { useSyncQueue } from '@/services/syncQueue';
import type { CustomCategories, UserProfile } from '@/types';

import { registerCustomCategoriesSync, useSettingsStore } from './settingsStore';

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
    // Paint from cache first.
    const cached = await cache.get<UserProfile>(StorageKeys.profile);
    if (cached) set({ profile: cached });

    if (!authService.isConfigured()) {
      // No backend wired up yet — sit on the auth screen, which explains how to
      // connect Supabase. Cached profile (if any) is still available.
      set({ status: 'unauthenticated' });
      return;
    }

    try {
      const session = await authService.getSession();
      if (!session) {
        set({ status: 'unauthenticated', session: null });
      } else {
        await get().hydrateFromSession(session);
      }
    } catch {
      set({ status: 'unauthenticated' });
    }

    // Keep the store in sync with Supabase auth events (refresh, sign-out).
    authService.onAuthStateChange((session) => {
      if (!session) {
        set({ status: 'unauthenticated', session: null, profile: null });
        void cache.remove(StorageKeys.profile);
      } else if (session.user.id !== get().session?.user.id) {
        void get().hydrateFromSession(session);
      } else {
        set({ session });
      }
    });
  },

  async hydrateFromSession(session: Session) {
    const email = session.user.email ?? '';
    const displayName = (session.user.user_metadata?.display_name as string) ?? '';
    try {
      const profile = await authService.ensureProfile(session.user.id, email, displayName);
      await cache.set(StorageKeys.profile, profile);
      setSentryUser({ id: session.user.id, email });
      syncEngine.start(session.user.id);
      set({ status: 'authenticated', session, profile });
      // Categories live on the account: fold in anything created on another
      // device before any screen resolves a category id to a label.
      useSettingsStore
        .getState()
        .mergeRemoteCustomCategories(
          profile.customCategories ?? { task: [], habit: [], routine: [] },
        );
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
    set({ busy: true });
    try {
      await authService.signOut();
    } finally {
      void notifications.cancelAll();
      const uid = get().session?.user.id ?? get().profile?.id ?? null;
      syncEngine.stop();
      if (uid) useSyncQueue.getState().clearForUser(uid);
      clearSyncLedger();
      await cache.clearAll();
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
