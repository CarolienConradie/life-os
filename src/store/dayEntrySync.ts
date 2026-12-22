import { cache, type StorageKey } from '@/services/storage';
import type { SyncEntity } from '@/services/syncQueue';
import { createId, mergeByNaturalKey, mergeRemoteRow } from '@/utils';

import { commitWrite } from './commitWrite';
import { loadSlice } from './loadSlice';

/**
 * Local-first sync for the slices with one entry per day, or per part of a day:
 * morning entries, reflections and daily state check-ins.
 *
 * Their identity is the day rather than an id. An entry not yet synced carries
 * an id made here and its row on the server another, so joining on id would show
 * the day twice. They are saved whole and never deleted, which is why none of
 * `recordSync`'s ledger applies.
 */
export interface EntrySlice<T> {
  entity: SyncEntity;
  /** A function for the reason `RecordSlice.service` is one. */
  service: () => {
    list: (userId: string) => Promise<T[]>;
    upsert: (entry: T) => Promise<T>;
  };
  cacheKey: StorageKey;
  read: () => T[];
  write: (entries: T[]) => void;
  markLoaded: () => void;
  /** The day, or the day and its slot. */
  keyOf: (entry: T) => string;
  order: (a: T, b: T) => number;
}

function save<T>(slice: EntrySlice<T>, entries: T[]): void {
  const sorted = [...entries].sort(slice.order);
  slice.write(sorted);
  void cache.set(slice.cacheKey, sorted);
}

export function loadEntries<T extends { updatedAt?: string }>(slice: EntrySlice<T>): Promise<void> {
  return loadSlice<T[]>({
    cacheKey: slice.cacheKey,
    markLoaded: slice.markLoaded,
    paint: slice.write,
    pull: async (userId) => {
      const remote = await slice.service().list(userId);
      save(slice, mergeByNaturalKey(slice.read(), remote, slice.keyOf));
    },
  });
}

function place<T>(slice: EntrySlice<T>, entry: T): void {
  const day = slice.keyOf(entry);
  save(slice, [entry, ...slice.read().filter((e) => slice.keyOf(e) !== day)]);
}

/** Save an entry over whatever its day already holds. */
export async function saveEntry<T extends { id: string }>(
  slice: EntrySlice<T>,
  entry: T,
): Promise<void> {
  place(slice, entry);
  await commitWrite({
    entity: slice.entity,
    kind: 'upsert',
    // Not the id, which changes when the server's row is adopted.
    recordId: slice.keyOf(entry),
    payload: entry,
  });
}

/** Send an entry, and take what the server then holds. For the engine. */
export async function sendEntry<T extends { id: string }>(
  slice: EntrySlice<T>,
  entry: T,
): Promise<void> {
  const saved = await slice.service().upsert(entry);
  // Saved again while this was on the wire: the newer answer stands.
  if (!slice.read().includes(entry)) return;
  // Overlaid, not replaced. `morning_entries` and `reflections` have no columns
  // for some of what the app keeps (mood, gratitude, notes for tomorrow), so the
  // row comes back without them, and taking it whole erased them here and from
  // the cache.
  place(slice, mergeRemoteRow(entry, saved));
}

/**
 * Put back an entry that lost to one written later on another device. `lost` is
 * the entry as the conflict log keeps it: everything the server holds, so what
 * only this device knows about the day is taken from the copy here.
 *
 * The answers keep the time they were given, `recordedAt`. Only the save is new.
 */
export function restoreEntry<T extends { id: string; updatedAt?: string }>(
  slice: EntrySlice<T>,
  lost: Partial<T>,
): Promise<void> {
  const day = slice.keyOf(lost as T);
  const here = slice.read().find((e) => slice.keyOf(e) === day);
  return saveEntry(slice, {
    ...here,
    ...lost,
    id: here?.id ?? createId(),
    updatedAt: new Date().toISOString(),
  } as T);
}
