import AsyncStorage from '@react-native-async-storage/async-storage';

import { cache, StorageKeys } from '@/services/storage';

import {
  registerCustomCategoriesSync,
  registerReminderPrefsSync,
  registerTaskViewsSync,
  useSettingsStore,
} from './settingsStore';

/**
 * Settings changed in the demo stay in memory. A list renamed or a category
 * added there used to stay in the device's cache, and the category merge at
 * the next real sign-in pushed it to that account.
 */

const pushed: unknown[] = [];
registerCustomCategoriesSync((c) => pushed.push(c));
registerReminderPrefsSync((p) => pushed.push(p));
registerTaskViewsSync((v) => pushed.push(v));

const errands = { id: 'errands', label: 'Errands', icon: 'cart-outline', color: '#7E9B8A' };
const demoList = { id: 'demo-list', label: 'Demo list', icon: 'star-outline', color: '#B07A5A' };
const SETTINGS = '@lifeos/settings';

/** Lets a write the store started without awaiting it land. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** What a visitor to the demo might do to its settings. */
function changeThingsInTheDemo() {
  const s = useSettingsStore.getState();
  s.updateTaskList('work', { label: 'Side hustle' });
  s.addTaskCategory(demoList);
  s.addHabitCategory({ ...demoList, id: 'demo-habit' });
  s.setTaskPrefs({ view: 'all', category: 'demo-list' });
  s.addSavedTaskFilter({ id: 'v1', name: 'Demo view', view: 'all', sort: 'due', category: 'all' });
  s.setReminders({ enabled: true });
  s.set({ themeMode: 'light' });
}

beforeAll(() => {
  jest.useFakeTimers({
    now: new Date('2026-10-21T10:00:00'),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});

afterAll(() => jest.useRealTimers());

beforeEach(async () => {
  await cache.clearAll();
  // This device before anyone tried the demo: a list of its own, a dark theme.
  await cache.set(StorageKeys.settings, {
    themeMode: 'dark',
    customTaskCategories: [errands],
    moduleSchemaVersion: 2,
  });
  await useSettingsStore.getState().hydrate();
  await settle();
  pushed.length = 0;
});

afterEach(() => useSettingsStore.getState().leaveDemo());

describe('settings in the demo', () => {
  it('changes them for the demo but writes nothing to the cache or the account', async () => {
    const before = await AsyncStorage.getItem(SETTINGS);

    useSettingsStore.getState().enterDemo();
    changeThingsInTheDemo();
    await settle();

    const s = useSettingsStore.getState();
    expect(s.customTaskCategories.map((c) => c.label)).toEqual([
      'Errands',
      'Side hustle',
      'Demo list',
    ]);
    expect(s.themeMode).toBe('light');
    expect(await AsyncStorage.getItem(SETTINGS)).toBe(before);
    expect(pushed).toEqual([]);
  });

  it('are back as they were when the demo is left', async () => {
    const before = { ...useSettingsStore.getState() };

    useSettingsStore.getState().enterDemo();
    changeThingsInTheDemo();
    useSettingsStore.getState().leaveDemo();

    expect(useSettingsStore.getState()).toEqual(before);
    expect(useSettingsStore.getState().customTaskCategories).toEqual([errands]);
  });

  it('go back to the ones from before the demo, not its own, if it is entered twice', () => {
    useSettingsStore.getState().enterDemo();
    useSettingsStore.getState().updateTaskList('work', { label: 'Side hustle' });
    useSettingsStore.getState().enterDemo();
    useSettingsStore.getState().leaveDemo();

    expect(useSettingsStore.getState().customTaskCategories).toEqual([errands]);
  });

  it('are saved and sent to the account again once the demo is over', async () => {
    useSettingsStore.getState().enterDemo();
    useSettingsStore.getState().leaveDemo();

    useSettingsStore.getState().addTaskCategory(demoList);
    await settle();

    expect(pushed).toHaveLength(1);
    const stored = await cache.get<{ customTaskCategories: unknown[] }>(StorageKeys.settings);
    expect(stored?.customTaskCategories).toEqual([errands, demoList]);
  });
});
