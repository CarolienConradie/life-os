/**
 * Offline-first reconciliation. When a fresh server list arrives, any locally
 * created records that never synced (they aren't in the remote set) must be
 * *preserved*, not overwritten away. This splits them out so the store can
 * keep them visible and flush them to the server.
 *
 * Both client and server now use UUID v4 ids, so format-based checks are no
 * longer possible — only the presence-in-remote-set check is reliable.
 */
export function splitPending<T extends { id: string }>(
  remote: T[],
  local: T[],
): { pending: T[]; merged: T[] } {
  const remoteIds = new Set(remote.map((r) => r.id));
  const pending = local.filter((i) => !remoteIds.has(i.id));
  return { pending, merged: [...pending, ...remote] };
}
