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

  /** Upsert by (user_id, date) — one morning entry per day. The client id is
   *  deliberately *not* sent: on a conflict the row keeps its existing PK, so
   *  re-saving a day never churns the server row's identity. A fresh insert
   *  gets a server-generated id, which the response returns to the store. */
  async upsert(input: MorningEntry): Promise<MorningEntry> {
    const { data, error } = await supabase
      .from(TABLE)
      .upsert(
        {
          user_id: input.userId,
          date: input.date,
          gratitude_list: input.gratitudeList,
          affirmations_used: input.affirmationsUsed,
          custom_affirmations: input.customAffirmations,
          daily_intention: input.dailyIntention,
          // When it was written, and where — distinct from `date`, which is the
          // day it is *about* (they diverge on a catch-up entry).
          recorded_at: input.recordedAt ?? new Date().toISOString(),
          timezone: input.timezone ?? null,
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
