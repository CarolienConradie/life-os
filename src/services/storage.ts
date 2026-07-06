import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Namespaced offline cache.
 *
 * Stores serialise their slice through here so data is available instantly on
 * cold start, before (or instead of) a network round-trip. This is the
 * persistence layer that makes LifeOS usable offline.
 */
const PREFIX = '@lifeos/';

export const StorageKeys = {
  tasks: 'tasks',
  habits: 'habits',
  routines: 'routines',
  goals: 'goals',
  wellness: 'wellness',
  morning: 'morning',
  reflections: 'reflections',
  profile: 'profile',
  settings: 'settings',
  onboarding: 'onboarding',
  values: 'values',
  cycle: 'cycle',
  moodCheckIns: 'moodCheckIns',
  shopping: 'shopping',
  shoppingLists: 'shoppingLists',
  medications: 'medications',
  medicationLogs: 'medicationLogs',
} as const;

export type StorageKey = (typeof StorageKeys)[keyof typeof StorageKeys];

export const cache = {
  async get<T>(key: StorageKey): Promise<T | null> {
    try {
      const raw = await AsyncStorage.getItem(PREFIX + key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },

  async set<T>(key: StorageKey, value: T): Promise<void> {
    try {
      await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // Non-fatal: caching is best-effort.
    }
  },

  async remove(key: StorageKey): Promise<void> {
    try {
      await AsyncStorage.removeItem(PREFIX + key);
    } catch {
      // ignore
    }
  },

  async clearAll(): Promise<void> {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const ours = keys.filter((k) => k.startsWith(PREFIX));
      await AsyncStorage.multiRemove(ours);
    } catch {
      // ignore
    }
  },
};
