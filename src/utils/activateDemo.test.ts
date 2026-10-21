import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';

import { cache, StorageKeys } from '@/services/storage';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import type { UserProfile } from '@/types';

import { activateDemo } from './activateDemo';
import { demoProfile } from './demoSeed';

/**
 * The demo, end to end: entered, played with, left — and then a real account
 * signed into on the same device. A list renamed in the demo used to stay in
 * the device's settings, and the category merge at that sign-in pushed it to
 * the account.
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

const UID = '11111111-1111-4111-8111-111111111111';
const session = { user: { id: UID, email: 'a@b.co', user_metadata: {} } } as unknown as Session;
const errands = { id: 'errands', label: 'Errands', icon: 'cart-outline', color: '#7E9B8A' };
const account: UserProfile = {
  ...demoProfile,
  id: UID,
  email: 'a@b.co',
  customCategories: { task: [errands], habit: [], routine: [] },
  reminderPrefs: null,
  taskViews: null,
};
const SETTINGS = '@lifeos/settings';

/** Lets a write the store started without awaiting it land. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

function renameAListAndAddOne() {
  useSettingsStore.getState().updateTaskList('work', { label: 'Side hustle' });
  useSettingsStore.getState().addTaskCategory({
    id: 'demo-list',
    label: 'Demo list',
    icon: 'star-outline',
    color: '#B07A5A',
  });
}

beforeAll(() => {
  jest.useFakeTimers({
    now: new Date('2026-10-21T10:00:00'),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});

afterAll(() => jest.useRealTimers());

beforeEach(async () => {
  mockEnsureProfile.mockReset().mockResolvedValue(account);
  mockUpdateProfile.mockReset().mockResolvedValue(account);
  await cache.clearAll();
  // This device before the demo: the list its owner made, and a dark theme.
  await cache.set(StorageKeys.settings, {
    themeMode: 'dark',
    customTaskCategories: [errands],
    moduleSchemaVersion: 2,
  });
  await useSettingsStore.getState().hydrate();
  useAuthStore.setState({ status: 'unauthenticated', session: null, profile: null });
});

afterEach(() => useSettingsStore.getState().leaveDemo());

describe('the demo leaves no settings behind', () => {
  it('signing out of it leaves the device’s settings exactly as they were', async () => {
    const stored = await AsyncStorage.getItem(SETTINGS);
    const inMemory = { ...useSettingsStore.getState() };

    activateDemo();
    renameAListAndAddOne();
    await settle();
    expect(useSettingsStore.getState().customTaskCategories).toHaveLength(3);
    expect(await AsyncStorage.getItem(SETTINGS)).toBe(stored);

    await useAuthStore.getState().signOut();

    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(await AsyncStorage.getItem(SETTINGS)).toBe(stored);
    expect(useSettingsStore.getState()).toEqual(inMemory);
  });

  it('a real sign-in after it sends the account nothing from the demo', async () => {
    activateDemo();
    renameAListAndAddOne();
    await useAuthStore.getState().signOut();

    await useAuthStore.getState().hydrateFromSession(session);
    await settle();

    expect(useAuthStore.getState().profile?.id).toBe(UID);
    expect(mockUpdateProfile).not.toHaveBeenCalled();
    expect(useSettingsStore.getState().customTaskCategories).toEqual([errands]);
  });

  it('a real sign-in arriving while still in it takes the settings from before it', async () => {
    activateDemo();
    renameAListAndAddOne();

    await useAuthStore.getState().hydrateFromSession(session);
    await settle();

    expect(mockUpdateProfile).not.toHaveBeenCalled();
    expect(useSettingsStore.getState().customTaskCategories).toEqual([errands]);
    const saved = await cache.get<{ customTaskCategories: unknown[] }>(StorageKeys.settings);
    expect(saved?.customTaskCategories).toEqual([errands]);
  });
});
