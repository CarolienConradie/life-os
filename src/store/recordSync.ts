import { isDuplicateKeyError, isMissingRowError } from '@/services/pgErrors';
import { cache, type StorageKey } from '@/services/storage';
import {
  confirmedIds,
  hydrateSyncLedger,
  noteDeletedLocally,
  noteDeletedRemotely,
  noteRestored,
  noteSynced,
  reconcileDeletions,
  wasConfirmedByServer,
} from '@/services/syncLedger';
import { enqueueMissingCreates, type SyncEntity, useSyncQueue } from '@/services/syncQueue';
import { mergeByUpdatedAt, rekeyLegacyIds, splitPending } from '@/utils';

import { commitWrite } from './commitWrite';
import { loadSlice } from './loadSlice';

/**
 * Local-first sync for the slices whose records have an id: tasks, habits,
 * routines, mood check-ins and day context.
 *
 * Each store describes its slice once, as a `RecordSlice`, and calls these
 * functions. What a store keeps for itself is its domain: what a new record
 * looks like, and what a tap changes. Everything after that lives here, in
 * order: this device first, then the cache, then the outbox, then the server.
 *
 * `createRow` and `sendEdit` are how the engine sends what these queue. It is the
 * only caller, so a write means the same thing sent now or days later.
 *
 * The slices keyed by a day rather than an id are `dayEntrySync`.
 */

interface SyncedRecord {
  id: string;
  userId?: string;
  updatedAt?: string;
}

interface RecordService<T> {
  /** Every row the user has. One missing from it is read as deleted. */
  list: (userId: string) => Promise<T[]>;
  create: (record: T) => Promise<T>;
  remove: (id: string) => Promise<void>;
}

interface EditableService<T> extends RecordService<T> {
  /** Throws an error `isMissingRowError` knows when there is no such row. */
  update: (id: string, patch: Partial<T>) => Promise<T>;
}

export interface RecordSlice<T, Service = RecordService<T>> {
  entity: SyncEntity;
  /** A function, because services and stores import each other: read while the
   *  modules are still loading, the service can be undefined. */
  service: () => Service;
  cacheKey: StorageKey;
  read: () => T[];
  write: (records: T[]) => void;
  markLoaded: () => void;
  /** Which end of the list a new record joins. */
  newest: 'first' | 'last';
  /** Put loaded records in the form the store holds: an order, a repair, a
   *  daily reset. `renamed` maps any id replaced on the way in to its new one. */
  shape?: (records: T[], renamed: ReadonlyMap<string, string>) => T[];
}

/** A slice whose records can be changed. Mood check-ins cannot: they are only
 *  ever added and removed. */
export type EditableSlice<T> = RecordSlice<T, EditableService<T>>;

function save<T>(slice: RecordSlice<T>, records: T[]): void {
  slice.write(records);
  void cache.set(slice.cacheKey, records);
}

function place<T extends SyncedRecord>(slice: RecordSlice<T>, record: T): void {
  const others = slice.read().filter((r) => r.id !== record.id);
  save(slice, slice.newest === 'first' ? [record, ...others] : [...others, record]);
}

export function loadRecords<T extends SyncedRecord>(slice: RecordSlice<T>): Promise<void> {
  const { entity, cacheKey, markLoaded, shape = (records: T[]) => records } = slice;
  return loadSlice<T[]>({
    cacheKey,
    markLoaded,
    paint: (cached) => slice.write(shape(cached, new Map())),
    pull: async (userId) => {
      await hydrateSyncLedger();
      // Taken before asking. A record created while the answer is on its way is
      // missing from it, and has not been deleted.
      const confirmed = confirmedIds(entity);
      const rows = await slice.service().list(userId);
      // Deletions first, both ways, so a record deleted elsewhere is not taken
      // for one the server never received and uploaded again.
      const { remote, local } = reconcileDeletions(entity, rows, slice.read(), confirmed);
      // Ids from before the uuid migration get real ones, or Postgres refuses
      // the record for good.
      const { records, idMap } = rekeyLegacyIds(mergeByUpdatedAt(local, remote));
      const merged = shape(records, idMap);
      save(slice, merged);
      noteSynced(
        entity,
        remote.map((r) => r.id),
      );
      // Whatever the server has never seen is sent (again). Its queued create
      // may be gone: set aside, or cleared by a sign-out.
      enqueueMissingCreates(entity, splitPending(remote, merged).pending, userId);
    },
  });
}

export async function addRecord<T extends SyncedRecord>(
  slice: RecordSlice<T>,
  record: T,
): Promise<void> {
  place(slice, record);
  await commitWrite({
    entity: slice.entity,
    kind: 'create',
    recordId: record.id,
    payload: record,
  });
}

/**
 * Change one or more records. Every change shows at once; then each is sent.
 *
 * All of them carry the moment they were made, `at`, here and on the server, so
 * an edit that waits days in the outbox still claims the time it was written.
 * See services/conditionalUpdate.ts.
 */
export async function editRecords<T extends SyncedRecord>(
  slice: EditableSlice<T>,
  edits: ReadonlyMap<string, Partial<T>>,
  at: string = new Date().toISOString(),
): Promise<void> {
  if (edits.size === 0) return;
  const stamped = new Map([...edits].map(([id, patch]) => [id, { ...patch, updatedAt: at }]));
  save(
    slice,
    slice.read().map((r) => {
      const patch = stamped.get(r.id);
      return patch ? { ...r, ...patch } : r;
    }),
  );
  await commitWrite(
    ...[...stamped].map(([recordId, payload]) => ({
      entity: slice.entity,
      kind: 'update' as const,
      recordId,
      payload,
    })),
  );
}

export async function removeRecords<T extends SyncedRecord>(
  slice: RecordSlice<T>,
  ids: readonly string[],
): Promise<void> {
  const removed = new Set(ids);
  save(
    slice,
    slice.read().filter((r) => !removed.has(r.id)),
  );
  // Before sending: until the server stops returning a row, a load would
  // otherwise merge it straight back in.
  for (const id of removed) noteDeletedLocally(slice.entity, id);
  await commitWrite(
    ...[...removed].map((recordId) => ({
      entity: slice.entity,
      kind: 'delete' as const,
      recordId,
    })),
  );
}

/** Bring back a record removed here: the undo of a delete. */
export async function restoreRecord<T extends SyncedRecord>(
  slice: RecordSlice<T>,
  record: T,
): Promise<void> {
  const { entity } = slice;
  place(slice, record);
  noteRestored(entity, record.id);
  // A delete still waiting would run first and take the record from the other
  // devices, for nothing.
  useSyncQueue.getState().withdrawDelete(entity, record.id);
  await commitWrite({ entity, kind: 'restore', recordId: record.id, payload: record });
}

/** Drop a record the server has already deleted. Local only: sends nothing. */
export function forgetRecord<T extends SyncedRecord>(slice: RecordSlice<T>, id: string): void {
  noteDeletedRemotely(slice.entity, id);
  const records = slice.read();
  if (!records.some((r) => r.id === id)) return;
  save(
    slice,
    records.filter((r) => r.id !== id),
  );
}

/**
 * Put a whole record on the server. One that is there already is an earlier
 * attempt whose answer was lost: ids are made on the device.
 */
export async function createRow<T extends SyncedRecord>(
  slice: RecordSlice<T>,
  record: T,
): Promise<void> {
  let saved: T | null = null;
  try {
    saved = await slice.service().create(record);
  } catch (err) {
    if (!isDuplicateKeyError(err)) throw err;
  }
  // Now confirmed, so its absence from a later list means it was deleted.
  await hydrateSyncLedger();
  noteSynced(slice.entity, [record.id]);
  // Take the row as saved, but only over the record as it was sent. An edit made
  // while the create was on the wire is newer than the row coming back.
  const row = saved;
  if (!row || !slice.read().includes(record)) return;
  save(
    slice,
    slice.read().map((r) => (r === record ? row : r)),
  );
}

/**
 * Send an edit. Finding no row to edit means one of two opposite things, and
 * the ledger tells them apart:
 *
 *   • the server had it: another device deleted it, so it goes from here too
 *   • it never arrived: the whole record is sent instead of the change
 *
 * Throws only when the edit should be tried again.
 */
export async function sendEdit<T extends SyncedRecord>(
  slice: EditableSlice<T>,
  id: string,
  patch: Partial<T>,
): Promise<void> {
  try {
    await slice.service().update(id, patch);
  } catch (err) {
    if (!isMissingRowError(err)) throw err;
    if (await wasConfirmedByServer(slice.entity, id)) {
      forgetRecord(slice, id);
      return;
    }
    const local = slice.read().find((r) => r.id === id);
    if (local) await createRow(slice, local);
  }
}
