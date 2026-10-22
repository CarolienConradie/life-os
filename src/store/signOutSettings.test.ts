import type { Session } from '@supabase/supabase-js';

import { cache, StorageKeys } from '@/services/storage';
import type { UserProfile } from '@/types';
import { demoProfile } from '@/utils/demoSeed';

import { useAuthStore } from './authStore';
import { useSettingsStore } from './settingsStore';

/**
 * Two accounts, one tab: the first signs out and the second signs in without a
 * reload. Sign-out cleared the device's cache but left the first account's
 * lists, saved views and reminder prefs in memory, and the second sign-in's
 * merges pushed them into the second account's profile. A sign-out this tab
 * only hears about — another tab's — left them the same way.
 */

jest.mock('@/services/syncEngine', () => ({
  syncEngine: { start: jest.fn(), stop: jest.fn(), flush: jest.fn() },
}));
jest.mock('@/services/sentry', () => ({ setUser: jest.fn(), captureException: jest.fn() }));

const mockEnsureProfile = jest.fn();
const mockUpdateProfile = jest.fn();
const mockGetSession = jest.fn();
let mockAuthListener: ((event: string, session: Session | null) => void) | null = null;
jest.mock('@/services/authService', () => ({
  authService: {
    isConfigured: () => true,
    getSession: () => mockGetSession(),
    onAuthStateChange: (listener: typeof mockAuthListener) => {
      mockAuthListener = listener;
      return () => undefined;
    },
    ensureProfile: (...a: unknown[]) => mockEnsureProfile(...a),
    updateProfile: (...a: unknown[]) => mockUpdateProfile(...a),
    signOut: () => Promise.resolve(),
  },
}));

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const sessionOf = (id: string) =>
  ({ user: { id, email: `${id}@b.co`, user_metadata: {} } }) as unknown as Session;

/** An account with nothing of its own on it yet. */
const profileOf = (id: string): UserProfile => ({
  ...demoProfile,
  id,
  email: `${id}@b.co`,
  customCategories: { task: [], habit: [], routine: [] },
  reminderPrefs: null,
  taskViews: null,
});

const aList = { id: 'a-list', label: 'Garden', icon: 'leaf-outline', color: '#7E9B8A' };
const aView = {
  id: 'a-view',
  name: 'Garden today',
  view: 'today',
  sort: 'due',
  category: 'a-list',
} as const;

/** Lets a write the store started without awaiting it land. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** Lets a sign-in the auth listener started, without awaiting it, finish. */
const settleAll = async () => {
  for (let i = 0; i < 10; i++) await settle();
};

/** Account A makes a list and a view, and turns reminders on. */
async function makeThingsAsA() {
  const s = useSettingsStore.getState();
  s.addTaskCategory(aList);
  s.addSavedTaskFilter(aView);
  s.setReminders({ enabled: true });
  await settle();
}

/** Account A signs in, makes a list and a view, turns reminders on, signs out. */
async function signInAsAMakeThingsAndSignOut() {
  await useAuthStore.getState().hydrateFromSession(sessionOf(A));
  await makeThingsAsA();
  await useAuthStore.getState().signOut();
  await settle();
}

/** This tab opens signed into A, and A makes things in it. */
async function openAsAAndMakeThings() {
  mockGetSession.mockResolvedValue({ session: sessionOf(A), offline: false });
  await useAuthStore.getState().initialize();
  expect(useAuthStore.getState().profile?.id).toBe(A);
  await makeThingsAsA();
}

/** What this tab hears when another signs out: the event, after which that
 *  tab empties the cache the two share. */
async function anotherTabSignsOut() {
  mockAuthListener!('SIGNED_OUT', null);
  await cache.clearAll();
  await settle();
}

/** A reload: memory as a fresh tab's, then the cache read back. */
async function reload() {
  useSettingsStore.getState().clearForSignOut();
  await useSettingsStore.getState().hydrate();
}

const callsFor = (id: string) => mockUpdateProfile.mock.calls.filter(([uid]) => uid === id);

beforeAll(() => {
  jest.useFakeTimers({
    now: new Date('2026-10-21T10:00:00'),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});

afterAll(() => jest.useRealTimers());

beforeEach(async () => {
  mockEnsureProfile.mockReset().mockImplementation((id: string) => Promise.resolve(profileOf(id)));
  mockUpdateProfile
    .mockReset()
    .mockImplementation((id: string, patch: Partial<UserProfile>) =>
      Promise.resolve({ ...profileOf(id), ...patch }),
    );
  mockGetSession.mockReset();
  await cache.clearAll();
  await reload();
  useAuthStore.setState({ status: 'unauthenticated', session: null, profile: null });
});

describe('signing out leaves the next account none of this one’s settings', () => {
  it('a second account signed into in the same tab is sent nothing of the first’s', async () => {
    await signInAsAMakeThingsAndSignOut();
    // A's own changes did go to A.
    expect(callsFor(A).length).toBeGreaterThan(0);

    await useAuthStore.getState().hydrateFromSession(sessionOf(B));
    await settle();

    expect(useAuthStore.getState().profile?.id).toBe(B);
    expect(callsFor(B)).toEqual([]);
    const s = useSettingsStore.getState();
    expect(s.customTaskCategories).toEqual([]);
    expect(s.savedTaskFilters).toEqual([]);
    expect(s.reminders.enabled).toBe(false);
  });

  it('the next write to the cleared cache carries none of them back', async () => {
    await signInAsAMakeThingsAndSignOut();

    useSettingsStore.getState().set({ hapticsEnabled: false });
    await settle();

    const saved = await cache.get<Record<string, unknown>>(StorageKeys.settings);
    expect(saved?.customTaskCategories).toEqual([]);
    expect(saved?.savedTaskFilters).toEqual([]);
    expect(saved?.savedTaskFiltersUpdatedAt).toBeUndefined();
    expect((saved?.reminders as { updatedAt?: string }).updatedAt).toBeUndefined();
  });
});

describe('nor does a sign-out this tab only heard about', () => {
  it('a second account signed into in another tab is sent nothing of the first’s from this one', async () => {
    await openAsAAndMakeThings();
    await anotherTabSignsOut();

    // B signs in over there; this tab hears it too.
    mockAuthListener!('SIGNED_IN', sessionOf(B));
    await settleAll();

    expect(useAuthStore.getState().profile?.id).toBe(B);
    expect(callsFor(B)).toEqual([]);
    const s = useSettingsStore.getState();
    expect(s.customTaskCategories).toEqual([]);
    expect(s.savedTaskFilters).toEqual([]);
    expect(s.reminders.enabled).toBe(false);
  });

  it('nor after this tab wrote them back to the cache and reloaded', async () => {
    await openAsAAndMakeThings();
    await anotherTabSignsOut();
    useSettingsStore.getState().set({ hapticsEnabled: false });
    await settle();
    await reload();

    await useAuthStore.getState().hydrateFromSession(sessionOf(B));
    await settle();

    expect(callsFor(B)).toEqual([]);
    expect(useSettingsStore.getState().customTaskCategories).toEqual([]);
  });

  it('the same account signing back in keeps its own, and sends the account what it lacks', async () => {
    await openAsAAndMakeThings();
    // The server ends the session: nothing clears the cache.
    mockAuthListener!('SIGNED_OUT', null);
    await settle();
    mockUpdateProfile.mockClear();

    mockAuthListener!('SIGNED_IN', sessionOf(A));
    await settleAll();

    const s = useSettingsStore.getState();
    expect(s.customTaskCategories).toEqual([aList]);
    expect(s.savedTaskFilters).toEqual([aView]);
    expect(s.reminders.enabled).toBe(true);
    // A's profile holds none of them (profileOf), as if their pushes were dropped.
    expect(callsFor(A)).toContainEqual([
      A,
      { customCategories: { task: [aList], habit: [], routine: [] } },
    ]);
  });

  it('settings saved before they recorded an account are the cached account’s', async () => {
    // A device as an older build left it: A's settings and profile, A's
    // session since ended on the server.
    await cache.set(StorageKeys.settings, {
      customTaskCategories: [aList],
      savedTaskFilters: [aView],
      savedTaskFiltersUpdatedAt: '2026-10-20T08:00:00.000Z',
      moduleSchemaVersion: 2,
    });
    await cache.set(StorageKeys.profile, profileOf(A));
    await reload();
    mockGetSession.mockResolvedValue({ session: null, offline: false });
    await useAuthStore.getState().initialize();
    expect(useAuthStore.getState().status).toBe('unauthenticated');

    await useAuthStore.getState().hydrateFromSession(sessionOf(B));
    await settle();

    expect(callsFor(B)).toEqual([]);
    expect(useSettingsStore.getState().customTaskCategories).toEqual([]);
  });
});
