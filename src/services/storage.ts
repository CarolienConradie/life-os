import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Namespaced offline cache.
 *
 * Stores serialise their slice through here so data is available instantly on
 * cold start, before (or instead of) a network round-trip. This is the
 * persistence layer that makes LifeOS usable offline.
 *
 * Cache versioning
 * ────────────────
 * Domain shapes evolve. When a `Task`, `Habit`, etc. gains or renames a field
 * we can't safely `JSON.parse` older payloads into the new shape — a returning
 * user would either crash or see corrupted state. To avoid that, every write
 * is stamped with `CACHE_VERSION`; on read we compare, and mismatched entries
 * are dropped (returning null, forcing a fresh reconcile from Supabase or an
 * empty state). Bump `CACHE_VERSION` whenever a persisted shape changes.
 */
const PREFIX = '@lifeos/';

/** Bump this when any persisted domain shape changes. Existing cached values
 *  become invisible and stores repopulate from the network / defaults. */
export const CACHE_VERSION = 1;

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
  dailyState: 'dailyState',
  dayContext: 'dayContext',
  ritualSkips: 'ritualSkips',
  shopping: 'shopping',
  shoppingLists: 'shoppingLists',
  medications: 'medications',
  medicationLogs: 'medicationLogs',
  events: 'events',
} as const;

export type StorageKey = (typeof StorageKeys)[keyof typeof StorageKeys];

interface Envelope<T> {
  v: number;
  d: T;
}

function isEnvelope<T>(raw: unknown): raw is Envelope<T> {
  return typeof raw === 'object' && raw !== null && 'v' in raw && 'd' in raw;
}

export const cache = {
  async get<T>(key: StorageKey): Promise<T | null> {
    try {
      const raw = await AsyncStorage.getItem(PREFIX + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as unknown;
      // Legacy (pre-versioning) writes are treated as invalid and dropped —
      // stores will repopulate from network or start empty. This is the same
      // behaviour a cache-version bump gets and keeps the read path simple.
      if (!isEnvelope<T>(parsed)) return null;
      if (parsed.v !== CACHE_VERSION) return null;
      return parsed.d;
    } catch {
      return null;
    }
  },

  async set<T>(key: StorageKey, value: T): Promise<void> {
    try {
      const envelope: Envelope<T> = { v: CACHE_VERSION, d: value };
      await AsyncStorage.setItem(PREFIX + key, JSON.stringify(envelope));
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
