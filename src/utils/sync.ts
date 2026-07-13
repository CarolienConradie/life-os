import { isLocalId } from './id';

/**
 * Offline-first reconciliation. When a fresh server list arrives, any locally
 * created records that never synced (they still carry a client id and aren't in
 * the remote set) must be *preserved*, not overwritten away. This splits them
 * out so the store can keep them visible and flush them to the server.
 */
export function splitPending<T extends { id: string }>(
  remote: T[],
  local: T[],
): { pending: T[]; merged: T[] } {
  const remoteIds = new Set(remote.map((r) => r.id));
  const pending = local.filter((i) => isLocalId(i.id) && !remoteIds.has(i.id));
  return { pending, merged: [...pending, ...remote] };
}
