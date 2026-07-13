import type { Reflection } from '@/types';

import { mapReflection } from './mappers';
import { supabase } from './supabase';

const TABLE = 'reflections';

export const reflectionService = {
  async list(userId: string): Promise<Reflection[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(90);
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapReflection);
  },

  /** Upsert by (user_id, date) — one reflection per day. */
  async upsert(input: Reflection): Promise<Reflection> {
    const { data, error } = await supabase
      .from(TABLE)
      .upsert(
        {
          // id omitted — DB generates uuid on insert; kept on (user_id,date) conflict.
          user_id: input.userId,
          date: input.date,
          intention_lived: input.intentionLived ?? null,
          went_well: input.wentWell,
          challenged: input.challenged,
          learned: input.learned,
          note: input.note ?? null,
          created_at: input.createdAt,
        },
        { onConflict: 'user_id,date' },
      )
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapReflection(data);
  },
};
