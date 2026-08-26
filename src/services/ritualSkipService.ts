import type { RitualSkip, SkippableRitual } from '@/types';

import { mapRitualSkip } from './mappers';
import { supabase } from './supabase';

const TABLE = 'ritual_skips';

/** Two rituals × ~a year. Small table; the whole series is worth having. */
const LIST_LIMIT = 800;

/**
 * The missingness log.
 *
 * A skip is a *recorded decision*, which is why it syncs at all: "declined" and
 * "never opened the app" look identical in the absence of an entry, and the days
 * a reflection gets skipped are not a random sample of days.
 *
 * Keyed by `(user_id, date, ritual)`, so an unskip is a delete on that key
 * rather than an id lookup — the client may never have seen the server's id.
 */
export const ritualSkipService = {
  async list(userId: string): Promise<RitualSkip[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(LIST_LIMIT);
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapRitualSkip);
  },

  async upsert(input: RitualSkip): Promise<RitualSkip> {
    const { data, error } = await supabase
      .from(TABLE)
      .upsert(
        {
          user_id: input.userId,
          date: input.date,
          ritual: input.ritual,
          created_at: input.createdAt,
        },
        { onConflict: 'user_id,date,ritual' },
      )
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapRitualSkip(data);
  },

  /** Remove by natural key — an unskip. */
  async remove(userId: string, date: string, ritual: SkippableRitual): Promise<void> {
    const { error } = await supabase
      .from(TABLE)
      .delete()
      .eq('user_id', userId)
      .eq('date', date)
      .eq('ritual', ritual);
    if (error) throw new Error(error.message);
  },
};
