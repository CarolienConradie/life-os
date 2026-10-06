import type { SyncConflict } from './conflictLog';
import { supabase } from './supabase';

/**
 * The shared half of the conflict log — the row the *other* device reads.
 *
 * `conflictLog` is local to the device that lost a race, which is the right
 * default and leaves one hole: the device that *won* never learns anything was
 * overwritten. If the phone's Monday edit loses to the laptop's Thursday edit,
 * only the phone can offer it back — and the phone is the one device whose user
 * already knows what they typed.
 *
 * So the losing device also writes it here, and every other device can see it.
 * See migration 0048.
 *
 * ── What is not sent ───────────────────────────────────────────────────────
 *
 * The winning row. It is the current row in its own table, which any device can
 * already read; a snapshot here would duplicate it and go stale the moment
 * anything edits the record again. A reader renders the conflict as "the live
 * record, against `losingPatch`". The losing device keeps its own snapshot
 * locally, because it needs one offline.
 */

const TABLE = 'sync_conflicts';

/** The row shape, snake_case as the database holds it. */
export interface SyncConflictRow {
  id: string;
  user_id: string;
  entity: string;
  record_id: string;
  losing_patch: Record<string, unknown>;
  losing_edited_at: string;
  winning_updated_at: string;
  detected_at: string;
  resolved_at: string | null;
}

/** A shared row as the app holds it. `winningRow` is local-only — see above. */
export type SharedConflict = Omit<SyncConflict, 'winningRow'> & { shared: true };

export function mapSharedConflict(row: SyncConflictRow): SharedConflict {
  return {
    id: row.id,
    entity: row.entity as SyncConflict['entity'],
    recordId: row.record_id,
    userId: row.user_id,
    losingPatch: row.losing_patch,
    losingEditedAt: row.losing_edited_at,
    winningUpdatedAt: row.winning_updated_at,
    detectedAt: row.detected_at,
    ...(row.resolved_at ? { restoredAt: row.resolved_at } : {}),
    shared: true,
  };
}

export const conflictsService = {
  async list(userId: string): Promise<SharedConflict[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('detected_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => mapSharedConflict(r as SyncConflictRow));
  },

  /**
   * Publish a conflict this device detected.
   *
   * An upsert on the event's natural key, not an insert: a refused write is
   * retried on the backoff schedule and loses again each time, so a plain
   * insert would either fail on the unique constraint or fill the table with
   * copies of one event. `ignoreDuplicates` because the first write is the
   * truthful one — a later retry has nothing new to say.
   */
  async publish(conflict: SyncConflict): Promise<void> {
    const { error } = await supabase.from(TABLE).upsert(
      {
        id: conflict.id,
        user_id: conflict.userId,
        entity: conflict.entity,
        record_id: conflict.recordId,
        losing_patch: conflict.losingPatch,
        losing_edited_at: conflict.losingEditedAt,
        winning_updated_at: conflict.winningUpdatedAt,
      },
      { onConflict: 'user_id,entity,record_id,losing_edited_at', ignoreDuplicates: true },
    );
    if (error) throw new Error(error.message);
  },

  /** Mark it settled, on whichever device settled it. */
  async resolve(id: string): Promise<void> {
    const { error } = await supabase
      .from(TABLE)
      .update({ resolved_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw new Error(error.message);
  },

  /**
   * Sweep resolved rows older than 90 days.
   *
   * Unlike the local log there is no "newest 50" for a row to fall out of, so
   * something has to clear them. An *unresolved* conflict is kept however old:
   * it holds the only copy of an edit the user has not decided about.
   *
   * Best-effort by design — this is housekeeping, and a failure costs nothing
   * but a few stale rows until the next load.
   */
  async prune(): Promise<void> {
    await supabase.rpc('prune_sync_conflicts');
  },
};
