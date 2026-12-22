import { isSupabaseConfigured } from '@/services/supabase';
import { syncEngine } from '@/services/syncEngine';
import { type SyncEntity, type SyncOpKind, useSyncQueue } from '@/services/syncQueue';

import { currentUserId } from './currentUser';

interface Write {
  entity: SyncEntity;
  kind: SyncOpKind;
  /** The record's id in the local store, or its natural key for keyed rows. */
  recordId: string;
  /** What is sent. A delete by id needs nothing. */
  payload?: object;
}

/**
 * Put writes in the outbox, then send them. Never rejects: a write that does not
 * land stays in the outbox, and the engine tries it again.
 *
 * The only way a store writes to the server. All of them are in the outbox before
 * the first is sent, so closing the app part-way loses none. How each one is sent
 * is the engine's to know, which is why there is nothing here to say it with.
 *
 * Signed out, or with no backend, it does nothing: that guard is what keeps the
 * demo from queueing writes for a server it does not have.
 */
export async function commitWrite(...writes: Write[]): Promise<void> {
  const userId = currentUserId();
  if (!isSupabaseConfigured || !userId) return;
  const queue = useSyncQueue.getState();
  for (const { entity, kind, recordId, payload = {} } of writes) {
    queue.enqueue({
      entity,
      kind,
      recordId,
      userId,
      payload: payload as Record<string, unknown>,
    });
  }
  // Last session's writes may still be loading. An older one to the same record
  // goes first.
  if (!queue.hydrated) await queue.hydrate();
  for (const { entity, recordId } of writes) await syncEngine.send({ userId, entity, recordId });
}
