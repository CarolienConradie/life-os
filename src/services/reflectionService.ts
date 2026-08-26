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

  /** Upsert by (user_id, date) — one reflection per day. The client id is
   *  deliberately *not* sent: on a conflict the row keeps its existing PK, so
   *  re-saving a day never churns the server row's identity. A fresh insert
   *  gets a server-generated id, which the response returns to the store. */
  async upsert(input: Reflection): Promise<Reflection> {
    const { data, error } = await supabase
      .from(TABLE)
      .upsert(
        {
          user_id: input.userId,
          date: input.date,
          intention_lived: input.intentionLived ?? null,
          went_well: input.wentWell,
          challenged: input.challenged,
          learned: input.learned,
          note: input.note ?? null,
          recorded_at: input.recordedAt ?? new Date().toISOString(),
          timezone: input.timezone ?? null,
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
