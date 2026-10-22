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
 * merges pushed them into the second account's profile.
 */

jest.mock('@/services/syncEngine', () => ({
  syncEngine: { start: jest.fn(), stop: jest.fn(), flush: jest.fn() },
}));
jest.mock('@/services/sentry', () => ({ setUser: jest.fn(), captureException: jest.fn() }));

const mockEnsureProfile = jest.fn();
const mockUpdateProfile = jest.fn();
jest.mock('@/services/authService', () => ({
  authService: {
    isConfigured: () => true,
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

/** Account A signs in, makes a list and a view, turns reminders on, signs out. */
async function signInAsAMakeThingsAndSignOut() {
  await useAuthStore.getState().hydrateFromSession(sessionOf(A));
  const s = useSettingsStore.getState();
  s.addTaskCategory(aList);
  s.addSavedTaskFilter(aView);
  s.setReminders({ enabled: true });
  await settle();
  await useAuthStore.getState().signOut();
  await settle();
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
  await cache.clearAll();
  await useSettingsStore.getState().hydrate();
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
