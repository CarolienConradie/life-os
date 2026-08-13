/**
 * Recognises the PostgREST "no row matched" response.
 *
 * `.update(...).select('*').single()` asks PostgREST to coerce the result to
 * one object. When the UPDATE matches zero rows it can't, and returns
 * PGRST116 — "Cannot coerce the result to a single JSON object".
 *
 * For a local-first app that means one specific thing: the record never
 * reached the server. Its create failed (or was lost), so every later edit
 * targets a row that doesn't exist and fails forever, which is exactly how a
 * task can live on one device and never appear on another. Callers use this to
 * self-heal by pushing the whole local record instead of the patch.
 */
export function isMissingRowError(err: unknown): boolean {
  const msg = (err as Error)?.message ?? '';
  return (
    msg.includes('PGRST116') ||
    msg.includes('Cannot coerce the result to a single JSON object') ||
    // Older PostgREST wording for the same condition.
    msg.includes('JSON object requested, multiple (or no) rows returned')
  );
}

/**
 * Recognises a primary-key collision (Postgres 23505).
 *
 * For a replayed create this is success, not failure: ids are client-generated,
 * so "the row already exists" is exactly the state the op was trying to reach.
 * It happens whenever an insert lands but its response is lost, or a queued
 * create is retried after a reconciliation already pushed the record. Treating
 * it as an error pins the sync indicator to a failure the user cannot clear and
 * eventually retires the op.
 *
 * Only meaningful for create/restore/upsert — an update can't collide.
 */
export function isDuplicateKeyError(err: unknown): boolean {
  const msg = (err as Error)?.message ?? '';
  return msg.includes('23505') || msg.includes('duplicate key value violates unique constraint');
}
