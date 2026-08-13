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
