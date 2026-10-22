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
  morning: 'morning',
  reflections: 'reflections',
  profile: 'profile',
  settings: 'settings',
  onboarding: 'onboarding',
  moodCheckIns: 'moodCheckIns',
  dailyState: 'dailyState',
  dayContext: 'dayContext',
  ritualSkips: 'ritualSkips',
  appDays: 'appDays',
  events: 'events',
} as const;

export type StorageKey = (typeof StorageKeys)[keyof typeof StorageKeys];

/** Keys written by features that have since been removed. See `pruneRetired`. */
const RETIRED_KEYS = [
  'goals',
  'wellness',
  'values',
  'cycle',
  'shopping',
  'shoppingLists',
  'medications',
  'medicationLogs',
] as const;

interface Envelope<T> {
  v: number;
  d: T;
}

function isEnvelope<T>(raw: unknown): raw is Envelope<T> {
  return typeof raw === 'object' && raw !== null && 'v' in raw && 'd' in raw;
}

/** Set while the demo runs: see `memoryOnly`. */
let writesDropped = false;

export const cache = {
  /**
   * Stop writing to the device, or start again. Reads and removals still work.
   *
   * For the demo, which lives in memory. Its rows carry real ids, and every
   * change in it wrote its whole store here, seeds included; closed part-way
   * through, it left them for the next account to sign in, whose `load()` read
   * them as its own rows the server had not received yet — and uploaded them.
   */
  memoryOnly(on: boolean) {
    writesDropped = on;
  },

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
    if (writesDropped) return;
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

  /**
   * Delete cached entries for features that no longer exist.
   *
   * Dropping a key from `StorageKeys` stops the app *writing* it; the bytes an
   * existing device already wrote stay on disk forever, because the version
   * envelope is only checked on read and nothing ever reads these again. On a
   * device that used the Goals, Values, Cycle, Wellness, Shopping or Medication
   * screens that is a few hundred KB of orphaned JSON.
   *
   * Idempotent and best-effort: it removes what it finds and says nothing.
   */
  async pruneRetired(): Promise<void> {
    try {
      await AsyncStorage.multiRemove(RETIRED_KEYS.map((k) => PREFIX + k));
    } catch {
      // ignore
    }
  },

  /** Delete every cached entry but those in `keep`. */
  async clearAll(keep: StorageKey[] = []): Promise<void> {
    try {
      const kept = new Set(keep.map((k) => PREFIX + k));
      const keys = await AsyncStorage.getAllKeys();
      const ours = keys.filter((k) => k.startsWith(PREFIX) && !kept.has(k));
      await AsyncStorage.multiRemove(ours);
    } catch {
      // ignore
    }
  },
};
