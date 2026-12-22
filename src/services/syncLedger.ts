import AsyncStorage from '@react-native-async-storage/async-storage';

import type { SyncEntity } from './syncQueue';

/**
 * The bookkeeping that makes deletions survive a round trip.
 *
 * Rows are hard-deleted, so a record simply *missing* from a server list is
 * ambiguous — it could be either of two opposite things:
 *
 *   • never synced (created here, the push hasn't landed) → keep it, push it
 *   • deleted on another device                          → drop it locally
 *
 * `mergeByUpdatedAt` names this exact fork and leaves it to the caller; nothing
 * was deciding it, so every caller took the first branch. A task deleted on the
 * phone was therefore *re-created* from the desktop's cache on the next load —
 * deletes appeared not to sync at all, and the ghost came back on both devices.
 *
 * This ledger supplies the missing signal, per device, with two id sets:
 *
 *   `synced`  ids the server has confirmed. Once an id is in here, its later
 *             absence from a list is a real deletion, not a pending create.
 *   `deleted` ids deleted locally whose delete may not have reached the server
 *             yet. These are stripped from incoming lists, so a load can't
 *             resurrect a record whose delete is still sitting in the queue.
 *
 * A local ledger rather than `deleted_at` tombstones: no migration, no
 * server change, and no rows to garbage-collect. The trade-off is that it is
 * per-device — a device that has never seen a record cannot know it was
 * deleted, which is fine because it has nothing to resurrect. If cross-device
 * delete history is ever needed for its own sake, tombstones are the upgrade.
 */

const STORAGE_KEY = '@lifeos/sync-ledger-v1';

type Ledger = Partial<Record<SyncEntity, { synced: string[]; deleted: string[] }>>;

let ledger: Ledger = {};
let hydrated = false;
let hydrating: Promise<void> | null = null;

function bucket(entity: SyncEntity): { synced: string[]; deleted: string[] } {
  ledger[entity] ??= { synced: [], deleted: [] };
  return ledger[entity]!;
}

function persist() {
  void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(ledger)).catch(() => {});
}

/** Idempotent, and safe to await from every store's `load()`. */
export async function hydrateSyncLedger(): Promise<void> {
  if (hydrated) return;
  if (hydrating) return hydrating;
  hydrating = (async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      ledger = raw ? (JSON.parse(raw) as Ledger) : {};
    } catch {
      ledger = {};
    }
    hydrated = true;
    hydrating = null;
  })();
  return hydrating;
}

/** Record that the server is known to hold these ids. */
export function noteSynced(entity: SyncEntity, ids: string[]): void {
  if (ids.length === 0) return;
  const b = bucket(entity);
  const next = new Set(b.synced);
  for (const id of ids) next.add(id);
  if (next.size === b.synced.length) return;
  b.synced = [...next];
  persist();
}

/**
 * Record a local delete. The id is tombstoned until the server stops returning
 * it, and dropped from `synced` so it can't also be read as a ghost.
 */
export function noteDeletedLocally(entity: SyncEntity, id: string): void {
  const b = bucket(entity);
  if (!b.deleted.includes(id)) b.deleted = [...b.deleted, id];
  b.synced = b.synced.filter((s) => s !== id);
  persist();
}

/**
 * Whether the server has ever confirmed holding this id. An edit that finds no
 * row for a confirmed id means the row was deleted elsewhere; for an id never
 * confirmed, it means the create has not landed yet.
 */
export async function wasConfirmedByServer(entity: SyncEntity, id: string): Promise<boolean> {
  await hydrateSyncLedger();
  return bucket(entity).synced.includes(id);
}

/** The ids the server is known to hold, as of now. For `reconcileDeletions`. */
export function confirmedIds(entity: SyncEntity): ReadonlySet<string> {
  return new Set(bucket(entity).synced);
}

/** The server has deleted this id (a realtime DELETE): nothing left to track. */
export function noteDeletedRemotely(entity: SyncEntity, id: string): void {
  const b = bucket(entity);
  if (!b.synced.includes(id) && !b.deleted.includes(id)) return;
  b.synced = b.synced.filter((s) => s !== id);
  b.deleted = b.deleted.filter((d) => d !== id);
  persist();
}

/** Undo a local delete (the undo toast), so the record can live again. */
export function noteRestored(entity: SyncEntity, id: string): void {
  const b = bucket(entity);
  if (!b.deleted.includes(id)) return;
  b.deleted = b.deleted.filter((d) => d !== id);
  persist();
}

export interface Reconciled<T> {
  /** Incoming records, minus any whose local delete hasn't landed yet. */
  remote: T[];
  /** Local records, minus those deleted on another device. */
  local: T[];
  /** Ids dropped as deleted elsewhere — for logging/tests. */
  ghosts: string[];
}

/**
 * Resolve a server list against the local cache, applying both directions of
 * deletion. Call before merging; feed the results to `mergeByUpdatedAt` and
 * `splitPending` so neither can resurrect a deleted record.
 *
 * `confirmed` is what the server held when the list was asked for. Pass it when
 * records can be created while the request is out: one confirmed since is
 * missing from the answer without having been deleted.
 */
export function reconcileDeletions<T extends { id: string }>(
  entity: SyncEntity,
  remote: T[],
  local: T[],
  confirmed: ReadonlySet<string> = confirmedIds(entity),
): Reconciled<T> {
  const b = bucket(entity);
  const tombstoned = new Set(b.deleted);

  // Our delete hasn't reached the server yet — ignore the row it still returns.
  const liveRemote = tombstoned.size ? remote.filter((r) => !tombstoned.has(r.id)) : remote;
  const remoteIds = new Set(liveRemote.map((r) => r.id));

  // The server confirmed this id once and no longer has it: deleted elsewhere.
  const ghosts: string[] = [];
  const liveLocal: T[] = [];
  for (const record of local) {
    if (!remoteIds.has(record.id) && confirmed.has(record.id)) ghosts.push(record.id);
    else liveLocal.push(record);
  }

  // A tombstone is only needed while the server still returns the row; once the
  // delete has landed it has done its job. Ghosts stop being ours to track.
  // (Checked against the raw list — `liveRemote` has the tombstones removed.)
  const stillNeeded = b.deleted.filter((id) => remote.some((r) => r.id === id));
  const prunedSynced = ghosts.length ? b.synced.filter((id) => !ghosts.includes(id)) : b.synced;
  if (stillNeeded.length !== b.deleted.length || prunedSynced.length !== b.synced.length) {
    b.deleted = stillNeeded;
    b.synced = prunedSynced;
    persist();
  }

  return { remote: liveRemote, local: liveLocal, ghosts };
}

/** Drop everything (sign-out): the local records it describes are gone too. */
export function clearSyncLedger(): void {
  ledger = {};
  void AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
}

/** Test seam — resets the in-memory ledger. */
export function __resetSyncLedger(next: Ledger = {}): void {
  ledger = next;
  hydrated = true;
  hydrating = null;
}
