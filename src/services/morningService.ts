import type { MorningEntry } from '@/types';

import { mapMorning } from './mappers';
import { supabase } from './supabase';

const TABLE = 'morning_entries';

export const morningService = {
  async list(userId: string): Promise<MorningEntry[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(90);
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapMorning);
  },

  /** Upsert by (user_id, date) — one morning entry per day. */
  async upsert(input: MorningEntry): Promise<MorningEntry> {
    const { data, error } = await supabase
      .from(TABLE)
      .upsert(
        {
          // id passed through — client generates a valid UUID v4 so the id is
          // consistent regardless of direct or sync-engine retry.
          id: input.id,
          user_id: input.userId,
          date: input.date,
          gratitude_list: input.gratitudeList,
          affirmations_used: input.affirmationsUsed,
          custom_affirmations: input.customAffirmations,
          daily_intention: input.dailyIntention,
          created_at: input.createdAt,
        },
        { onConflict: 'user_id,date' },
      )
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapMorning(data);
  },
};
