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

/**
 * Overlay a remote row on its local counterpart without dropping fields the
 * server does not carry.
 *
 * `morning_entries` and `reflections` have client-side fields with no column
 * behind them (the morning/evening state check-in: mood, energy, sleepQuality,
 * excitement, gratitude, tomorrowNotes…). Their mappers therefore return rows
 * where those keys are simply absent. A plain `remote` replacement silently
 * erased them — from memory *and*, once persisted, from the AsyncStorage cache
 * that held the only surviving copy.
 *
 * So: remote wins for every key it actually carries (including a deliberate
 * clear, e.g. `gratitudeList: []`), and local supplies the rest. A key the
 * server has no column for can never be un-set by a round-trip.
 */
export function mergeRemoteRow<T extends object>(local: T, remote: T): T {
  const out = { ...local };
  for (const [key, value] of Object.entries(remote)) {
    if (value === undefined) continue;
    (out as Record<string, unknown>)[key] = value;
  }
  return out;
}

/**
 * Merge for the one-row-per-day slices (morning entries, reflections) whose
 * natural key is `date` and which carry no `updatedAt` to compare.
 *
 * Remote wins field-by-field where a day exists on both sides — the server copy
 * is canonical for everything it stores, but see `mergeRemoteRow` for why it
 * must not clobber the fields it doesn't. Local-only days are **kept**, which
 * is the other half of the point: these stores previously did
 * `set({ entries: remote })`, so a reflection written offline vanished from the
 * UI the moment a load ran before the sync queue had drained. It reappeared
 * once the queued write landed, but watching your own writing disappear is
 * alarming and reads as data loss.
 */
/**
 * LWW merge for a slice whose identity is a **natural key** rather than an id.
 *
 * The upsert-by-key entities (daily state check-ins, keyed by date + slot) can
 * hold a client-generated id locally and a server-generated one remotely for
 * the same logical row, so `mergeByUpdatedAt` — which joins on `id` — would
 * keep both and show the day twice. Joining on the natural key instead, and
 * comparing `updatedAt` to pick the winner, is the same policy applied at the
 * right grain.
 *
 * Remote wins ties: once the server has a copy it is canonical, and an equal
 * timestamp means the local row is what produced it.
 */
export function mergeByNaturalKey<T extends { updatedAt?: string | null }>(
  local: T[],
  remote: T[],
  keyOf: (row: T) => string,
): T[] {
  const byKey = new Map<string, T>();
  for (const l of local) byKey.set(keyOf(l), l);
  for (const r of remote) {
    const key = keyOf(r);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, r);
      continue;
    }
    const localTs = existing.updatedAt ?? '';
    const remoteTs = r.updatedAt ?? '';
    byKey.set(key, localTs > remoteTs ? existing : mergeRemoteRow(existing, r));
  }
  return Array.from(byKey.values());
}

export function mergeByDate<T extends { date: string }>(local: T[], remote: T[]): T[] {
  const byDate = new Map<string, T>();
  for (const l of local) byDate.set(l.date, l);
  for (const r of remote) {
    const existing = byDate.get(r.date);
    byDate.set(r.date, existing ? mergeRemoteRow(existing, r) : r);
  }
  return Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? 1 : -1));
}
