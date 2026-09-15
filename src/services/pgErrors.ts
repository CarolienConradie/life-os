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

/**
 * Recognises a failure that never reached the server: no connection, a dropped
 * connection, or a timeout.
 *
 * The outbox treats these differently from everything else. Being offline for a
 * morning is the case a local-first app exists for, so a write that failed only
 * because there was no network must never count toward retiring it. Each
 * platform words a failed `fetch` differently, hence the list.
 */
export function isConnectivityError(err: unknown): boolean {
  if (err == null) return false;
  const name = (err as { name?: string }).name ?? '';
  if (name === 'AuthRetryableFetchError') return true;
  const msg = (typeof err === 'string' ? err : ((err as Error).message ?? '')).toLowerCase();
  return (
    msg.includes('network request failed') || // React Native
    msg.includes('failed to fetch') || // Chromium
    msg.includes('load failed') || // Safari
    msg.includes('networkerror') || // Firefox
    msg.includes('fetch failed') || // Node / undici
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('etimedout') ||
    msg.includes('econnrefused') ||
    msg.includes('enotfound') ||
    msg.includes('offline')
  );
}

/**
 * Turns a sync failure into something a person can act on.
 *
 * The sync indicator used to print the raw driver string — "Cannot coerce the
 * result to a single JSON object", or a bare `TypeError: Failed to fetch`.
 * That tells the user nothing about what to do, and reads as the app being
 * broken rather than the network being out.
 *
 * Each branch answers two questions: what happened, and is there anything to
 * do about it. Where there is nothing to do, the message says so plainly
 * rather than implying the user should act — writes are queued locally, so
 * "not synced yet" is genuinely safe.
 */
export function describeSyncError(err: unknown): string {
  const msg = ((err as Error)?.message ?? String(err ?? '')).toLowerCase();

  if (
    msg.includes('failed to fetch') ||
    msg.includes('network request failed') ||
    msg.includes('networkerror') ||
    msg.includes('offline')
  ) {
    return 'No connection. Your changes are saved on this device and will sync when you’re back online.';
  }

  if (msg.includes('timeout') || msg.includes('timed out') || msg.includes('etimedout')) {
    return 'The server took too long to answer. Your changes are safe here — try again in a moment.';
  }

  if (
    msg.includes('jwt') ||
    msg.includes('401') ||
    msg.includes('unauthorized') ||
    msg.includes('invalid token')
  ) {
    return 'Your session has expired. Sign in again to start syncing.';
  }

  if (msg.includes('42501') || msg.includes('row-level security') || msg.includes('403')) {
    return 'This account doesn’t have permission to save that. It’s still here on this device.';
  }

  if (msg.includes('503') || msg.includes('502') || msg.includes('service unavailable')) {
    return 'The server is unavailable right now. Your changes are saved here and will sync once it’s back.';
  }

  return 'Couldn’t sync your latest changes. They’re saved on this device — tap to try again.';
}
