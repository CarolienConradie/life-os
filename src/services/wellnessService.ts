import type { WellnessCheckIn } from '@/types';

import { mapWellness } from './mappers';
import { supabase } from './supabase';

const TABLE = 'wellness_checkins';

export const wellnessService = {
  async list(userId: string): Promise<WellnessCheckIn[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(60);
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapWellness);
  },

  /** Upsert by (user_id, date) so a day has at most one check-in. */
  async upsert(input: WellnessCheckIn): Promise<WellnessCheckIn> {
    const { data, error } = await supabase
      .from(TABLE)
      .upsert(
        {
          // id passed through — client generates a valid UUID v4 so the id is
          // consistent regardless of direct or sync-engine retry.
          id: input.id,
          user_id: input.userId,
          date: input.date,
          mood: input.mood,
          energy: input.energy,
          focus: input.focus,
          stress: input.stress,
          sleep_quality: input.sleepQuality,
          note: input.note ?? null,
          created_at: input.createdAt,
        },
        { onConflict: 'user_id,date' },
      )
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapWellness(data);
  },
};
