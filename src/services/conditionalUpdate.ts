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
  const { data, error } = await supabase
    .from(table)
    .update(payload)
    .eq('id', id)
    .lte('updated_at', editedAt)
    .select('*');
  if (error) throw new Error(error.message);
  if (data && data.length > 0) return { row: data[0] as Row, applied: true };

  // Nothing matched, which is two different things: the row is gone, or it is
  // newer than this edit. Only a read tells them apart, and it only runs on
  // this rare path.
  const { data: current, error: readError } = await supabase
    .from(table)
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!current) {
    // The wording `isMissingRowError` recognises, so a row the server never
    // received is still healed by re-creating it.
    throw new Error(`PGRST116: no row in ${table} with id ${id}`);
  }

  // The edit lost. Keep it: the user typed it, and until now the only trace of
  // it was the local copy that the next `load()` would overwrite. See
  // conflictLog.ts for the sequence this covers.
  //
  // Recording must never fail the write. The server's answer is already correct
  // and the caller's job is to adopt it; a broken log is a lost audit trail, not
  // a lost edit, so it stays a warning in the console rather than a throw.
  try {
    const userId = currentUserId();
    if (userId) {
      useConflictLog.getState().note({
        entity: conflict.entity,
        recordId: id,
        userId,
        losingPatch: conflict.edit,
        losingEditedAt: editedAt,
        winningRow: current as Record<string, unknown>,
        winningUpdatedAt: String((current as Record<string, unknown>).updated_at ?? ''),
      });
    }
  } catch (err) {
    if (__DEV__) console.warn('[conflictLog] could not record a lost edit', err);
  }

  return { row: current as Row, applied: false };
}
