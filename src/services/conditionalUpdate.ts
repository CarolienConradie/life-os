import { currentUserId } from '@/store/currentUser';

import { useConflictLog } from './conflictLog';
import { supabase } from './supabase';
import type { SyncEntity } from './syncQueue';

/**
 * Apply an edit only if the server's copy is not newer than the edit itself.
 *
 * The problem this solves: an `update` used to stamp `updated_at` with the
 * clock at *send* time and apply unconditionally. An edit made offline on
 * Monday and flushed on Friday therefore arrived stamped Friday and overwrote a
 * genuine Thursday edit from another device — the older change winning because
 * it synced later, which is the opposite of what docs/sync.md promises and of
 * what the load-time merge does.
 *
 * So the edit carries its own timestamp, and the write is conditional on the
 * server not already holding something newer. That makes last-write-wins mean
 * *written* last rather than *sent* last, and makes it agree with
 * `mergeByUpdatedAt` — the two used to disagree, one honouring edit order and
 * the other arrival order.
 */
export interface ConditionalUpdate<Row> {
  /** The row as the server holds it now. */
  row: Row;
  /**
   * False when the server's copy was newer, so the edit was not applied. The
   * caller has lost the race by design; `row` is the winner. Local state is
   * left alone and corrects itself on the next load, where the merge prefers
   * the same row for the same reason.
   */
  applied: boolean;
}

/**
 * Update `table`'s row `id`, unless its `updated_at` is past `editedAt`.
 *
 * Throws the usual missing-row error when there is no such row at all, so the
 * callers' heal-by-create path still recognises it.
 *
 * `conflict` is what a lost edit is filed under. It is required rather than
 * optional on purpose: this function is the only place in the app that learns an
 * edit was discarded, and an optional argument here would mean a new caller
 * silently goes back to losing writes without a record — which is exactly the
 * state this replaced.
 */
export interface ConflictContext {
  entity: SyncEntity;
  /**
   * The edit in **domain** shape, not the snake_case payload on the wire.
   *
   * This is what a restore replays, and it goes back through the same
   * `store.update(id, patch)` any other edit does — so it has to be the shape
   * that takes. Keeping the DB payload here instead would mean the restore path
   * needed its own snake-to-camel conversion that nothing else in the app uses,
   * which is a second mapping to keep correct for no gain.
   */
  edit: Record<string, unknown>;
}

export async function updateIfNotStale<Row>(
  table: string,
  id: string,
  payload: Record<string, unknown>,
  editedAt: string,
  conflict: ConflictContext,
): Promise<ConditionalUpdate<Row>> {
  const written = await writeIfNotStale<Row>(table, { id }, payload, editedAt);
  // The wording `isMissingRowError` recognises, so a row the server never
  // received is still healed by re-creating it.
  if (!written) throw new Error(`PGRST116: no row in ${table} with id ${id}`);
  if (!written.applied) noteLostEdit(id, editedAt, written.row as Stamped, conflict);
  return written;
}

type Stamped = { updated_at?: string | null };

/**
 * The race itself, for whichever way the row is found. Null when there is none.
 *
 * The same write can arrive twice: its answer was lost, or the app was closed
 * before it came. The second time must change nothing, not even `updated_at`,
 * which would otherwise move on to the server's clock (migration 0072) and beat
 * an edit another device made in between.
 */
async function writeIfNotStale<Row>(
  table: string,
  key: Record<string, unknown>,
  columns: Record<string, unknown>,
  editedAt: string,
): Promise<ConditionalUpdate<Row> | null> {
  const newer = await supabase
    .from(table)
    .update(columns)
    .match(key)
    .lt('updated_at', editedAt)
    .select('*');
  if (newer.error) throw new Error(newer.error.message);
  if (newer.data?.length) return { row: newer.data[0] as Row, applied: true };

  // Nothing matched: the row is gone, or newer than this edit, or was last
  // written at this very moment. Only a read tells them apart, and it only runs
  // on this rare path.
  const held = await supabase.from(table).select('*').match(key).maybeSingle();
  if (held.error) throw new Error(held.error.message);
  if (!held.data) return null;
  const row = held.data as Row & Stamped;
  if (Date.parse(row.updated_at ?? '') !== Date.parse(editedAt)) return { row, applied: false };
  if (saysAlready(row, columns)) return { row, applied: true };

  // Two different edits in one millisecond. The later to arrive is the later made.
  const tied = await supabase
    .from(table)
    .update(columns)
    .match(key)
    .lte('updated_at', editedAt)
    .select('*');
  if (tied.error) throw new Error(tied.error.message);
  return tied.data?.length ? { row: tied.data[0] as Row, applied: true } : { row, applied: false };
}

/** Whether every column sent is on the row already. A doubtful one counts as
 *  not, which only means the write is made again. */
function saysAlready(row: object, columns: Record<string, unknown>): boolean {
  return Object.entries(columns).every(
    ([column, value]) =>
      value === undefined || isSame((row as Record<string, unknown>)[column], value),
  );
}

const INSTANT = /^\d{4}-\d{2}-\d{2}T/;

function isSame(held: unknown, sent: unknown): boolean {
  if (held === sent || (held ?? null) === (sent ?? null)) return true;
  if (typeof held === 'string' && typeof sent === 'string') {
    // Postgres writes the same instant its own way: `+00:00` for `Z`.
    return INSTANT.test(held) && INSTANT.test(sent) && Date.parse(held) === Date.parse(sent);
  }
  if (!held || !sent || typeof held !== 'object' || typeof sent !== 'object') return false;
  // jsonb does not keep the order of keys, and has no undefined.
  const fields = new Set([...Object.keys(held), ...Object.keys(sent)]);
  return [...fields].every((f) =>
    isSame((held as Record<string, unknown>)[f], (sent as Record<string, unknown>)[f]),
  );
}

/** An entry kept one to a day, or one to a part of the day, as it is saved. */
export interface DayEntrySave<Row, Entry> {
  entity: SyncEntity;
  /** What the app calls it: its date, or `date#slot`. */
  recordId: string;
  /** The columns that say which entry it is. */
  key: Partial<Row>;
  /** Every other column. These are saved whole. */
  values: Partial<Row>;
  /** When it was written, which is not when it is sent. */
  editedAt: string;
  map: (row: Row) => Entry;
}

/**
 * Save a day's entry, unless the server's copy was written after this one.
 * Resolves with the entry the server holds now, whichever that is.
 *
 * `updateIfNotStale` for entries that are found by their day rather than an id,
 * and are made and changed by the same save.
 *
 * Added first and only then updated, so there is no gap between the two for
 * another device's save to fall into: once the insert has been skipped the row
 * exists, and these are never deleted.
 */
export async function saveIfNotStale<Row extends Stamped, Entry>(
  table: string,
  { entity, recordId, key, values, editedAt, map }: DayEntrySave<Row, Entry>,
): Promise<Entry> {
  const entry = { ...key, ...values, updated_at: editedAt };

  const added = await supabase
    .from(table)
    .upsert(entry, { onConflict: Object.keys(key).join(','), ignoreDuplicates: true })
    .select('*');
  if (added.error) throw new Error(added.error.message);
  if (added.data?.length) return map(added.data[0] as Row);

  const written = await writeIfNotStale<Row>(table, key, entry, editedAt);
  if (!written) throw new Error(`${table} skipped an entry it does not have`);
  if (!written.applied) {
    // Read back from what was sent, so the log, which the other devices share,
    // holds nothing the server does not already keep. An empty answer is `null`
    // rather than absent, or it would be gone once stored, and restoring the
    // entry would leave the winner's answer in its place.
    const sent = Object.entries(map({ ...key, ...values } as Row) as object);
    const edit = Object.fromEntries(
      sent.filter(([field]) => field !== 'id').map(([field, value]) => [field, value ?? null]),
    );
    noteLostEdit(recordId, editedAt, written.row, { entity, edit });
  }
  return map(written.row);
}

/**
 * Keep an edit that lost. The user typed it, and until this existed the only
 * trace of it was the local copy that the next `load()` would overwrite. See
 * conflictLog.ts for the sequence this covers.
 *
 * Recording must never fail the write. The server's answer is already correct
 * and the caller's job is to adopt it; a broken log is a lost audit trail, not
 * a lost edit, so it stays a warning in the console rather than a throw.
 */
function noteLostEdit(
  recordId: string,
  editedAt: string,
  winner: Stamped,
  { entity, edit }: ConflictContext,
): void {
  try {
    const userId = currentUserId();
    if (!userId) return;
    useConflictLog.getState().note({
      entity,
      recordId,
      userId,
      losingPatch: edit,
      losingEditedAt: editedAt,
      winningRow: winner as Record<string, unknown>,
      winningUpdatedAt: winner.updated_at ?? '',
    });
  } catch (err) {
    if (__DEV__) console.warn('[conflictLog] could not record a lost edit', err);
  }
}
