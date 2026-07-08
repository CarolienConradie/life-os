/**
 * Last-write-wins merge for offline-first reconciliation.
 *
 * When a store paints from cache then reconciles with a remote list, we can't
 * just replace local with remote — the user may have edited a record offline
 * more recently than the server has seen. Compare `updatedAt` per record and
 * keep whichever is fresher.
 *
 * This is a pragmatic conflict policy: it accepts occasional field-level
 * overwrites in exchange for zero coordination overhead. Fine for personal
 * data where the same human is on both devices; unsuitable for multi-user
 * collaboration (would need CRDT / operational transform).
 */

interface Timestamped {
  id: string;
  updatedAt?: string | null;
}

export function mergeByUpdatedAt<T extends Timestamped>(local: T[], remote: T[]): T[] {
  const byId = new Map<string, T>();
  for (const r of remote) byId.set(r.id, r);
  for (const l of local) {
    const existing = byId.get(l.id);
    if (!existing) {
      // Local-only record; the caller should decide whether it's a pending
      // create (server hasn't seen it) or a stale ghost (server deleted it).
      // We keep it here — deletion via server is handled by the sync queue.
      byId.set(l.id, l);
      continue;
    }
    const localTs = l.updatedAt ?? '';
    const remoteTs = existing.updatedAt ?? '';
    byId.set(l.id, localTs > remoteTs ? l : existing);
  }
  return Array.from(byId.values());
}
