import { supabase } from './supabase';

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
 */
export async function updateIfNotStale<Row>(
  table: string,
  id: string,
  payload: Record<string, unknown>,
  editedAt: string,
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
  return { row: current as Row, applied: false };
}
