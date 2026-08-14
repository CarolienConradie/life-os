/**
 * Offline-first reconciliation. When a fresh server list arrives, any locally
 * created records that never synced (they aren't in the remote set) must be
 * *preserved*, not overwritten away. This splits them out so the store can
 * keep them visible and flush them to the server.
 *
 * Both client and server now use UUID v4 ids, so format-based checks are no
 * longer possible — only the presence-in-remote-set check is reliable.
 */
import { createId, isUuid } from './id';

export function splitPending<T extends { id: string }>(
  remote: T[],
  local: T[],
): { pending: T[]; merged: T[] } {
  const remoteIds = new Set(remote.map((r) => r.id));
  const pending = local.filter((i) => !remoteIds.has(i.id));
  return { pending, merged: [...pending, ...remote] };
}

/**
 * Give real uuids to records still carrying a pre-UUID-migration id.
 *
 * Before commit 3554444 ids looked like `habit_lx3k9a2b`. Postgres rejects those
 * in a `uuid` column, so any record created back then and never synced could
 * *never* be inserted — it lived on one device forever. Simply refusing to send
 * them keeps that data stranded, and sending them as-is makes the sync queue
 * fail on every retry ("invalid input syntax for type uuid"), which is what
 * surfaces in the sync indicator.
 *
 * Re-keying is safe precisely because these records are absent from the server:
 * nothing remote points at the old id. The returned `idMap` lets callers fix up
 * any local references (e.g. `routine.backupRoutineId`) before they dangle.
 */
export function rekeyLegacyIds<T extends { id: string }>(
  records: T[],
): { records: T[]; idMap: Map<string, string> } {
  const idMap = new Map<string, string>();
  for (const r of records) {
    if (!isUuid(r.id)) idMap.set(r.id, createId());
  }
  if (idMap.size === 0) return { records, idMap };
  return {
    records: records.map((r) => {
      const fresh = idMap.get(r.id);
      return fresh ? { ...r, id: fresh } : r;
    }),
    idMap,
  };
}
