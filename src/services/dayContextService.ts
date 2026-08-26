import type { DayContext } from '@/types';

import { mapDayContext } from './mappers';
import { supabase } from './supabase';

const TABLE = 'day_context';

const LIST_LIMIT = 500;

/**
 * Contextual markers for a day — illness, travel, a deadline, a conflict.
 *
 * Unlike the other day-scoped slices this is **not** one row per day: being ill
 * *and* travelling is two facts about the same day, and collapsing them would
 * lose one. So it is a plain create/update/delete entity keyed by id, not an
 * upsert-by-date.
 */
export const dayContextService = {
  async list(userId: string): Promise<DayContext[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(LIST_LIMIT);
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapDayContext);
  },

  async create(input: DayContext): Promise<DayContext> {
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        // Client-generated id, so a direct write and a queued retry can't create
        // two rows for the same marker.
        id: input.id,
        user_id: input.userId,
        date: input.date,
        kind: input.kind,
        note: input.note ?? null,
        created_at: input.createdAt,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapDayContext(data);
  },

  async update(id: string, patch: Partial<DayContext>): Promise<DayContext> {
    const row: Record<string, unknown> = {};
    if (patch.date !== undefined) row.date = patch.date;
    if (patch.kind !== undefined) row.kind = patch.kind;
    if (patch.note !== undefined) row.note = patch.note ?? null;
    const { data, error } = await supabase
      .from(TABLE)
      .update(row)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapDayContext(data);
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};
