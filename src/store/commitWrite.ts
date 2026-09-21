import { isSupabaseConfigured } from '@/services/supabase';
import { type SyncEntity, type SyncOpKind, useSyncQueue } from '@/services/syncQueue';

import { currentUserId } from './currentUser';

interface CommitWrite {
  entity: SyncEntity;
  kind: SyncOpKind;
  /** The record's id in the local store, or its natural key for keyed rows. */
  recordId: string;
  /** What a retry needs to replay the write. A delete needs nothing. */
  payload?: Record<string, unknown>;
  /** The Supabase call. Its result is passed back to `onSent`. */
  send: () => Promise<unknown>;
  /** Runs only when the write reached the server, with whatever it returned. */
  onSent?: (result: unknown) => void;
}

/**
 * Send a write, and queue it for retry if it does not land.
 *
 * Every store repeated this: read the user id, do nothing when there is no
 * backend, try the call, and on any failure enqueue an op with the same five
 * fields. Twenty-odd copies of one policy is twenty-odd chances for one of
 * them to forget `lastError`, or the user id, or the `isSupabaseConfigured`
 * guard — and the guard is what keeps demo mode from queueing writes for a
 * server that was never configured.
 *
 * Deliberately not used where the catch does real recovery — the heal-by-create
 * paths in tasks, habits and routines decide between re-creating a row and
 * forgetting it, which is not this policy and should stay visible where it is.
 */
export async function commitWrite({
  entity,
  kind,
  recordId,
  payload,
  send,
  onSent,
}: CommitWrite): Promise<void> {
  const userId = currentUserId();
  if (!isSupabaseConfigured || !userId) return;
  try {
    const result = await send();
    onSent?.(result);
  } catch (err) {
    useSyncQueue.getState().enqueue({
      entity,
      kind,
      recordId,
      userId,
      payload: payload ?? {},
      lastError: (err as Error)?.message,
    });
  }
}
