import type { AppDay, ISODateString } from '@/types';

import { mapAppDay } from './mappers';
import { supabase } from './supabase';

const TABLE = 'app_days';

/** Two years of days. One row per date; the whole series is worth having. */
const LIST_LIMIT = 800;

/**
 * The app's own record of a date — was it open, and was the day closed.
 *
 * ── Why these are functions and not upserts ─────────────────────────────────
 *
 * `first_open_at` and `last_open_at` merge by `least`/`greatest`, and
 * `closed_at` by `coalesce`. Those rules commute, which is what lets two
 * devices write the same day in any order and converge — a plain upsert would
 * replace, and the phone opening at 08:00 would be erased by the laptop opening
 * at 09:00 and not having pulled yet.
 *
 * PostgREST cannot express that merge, so it lives in migration 0049 next to
 * the table and both writes go through `rpc`. The alternative — reading the row,
 * merging on the client, writing it back — is last-write-wins on a value that
 * has a correct merge, which is the one case where this app's usual LWW is
 * simply wrong.
 */
export const appDayService = {
  async list(userId: string): Promise<AppDay[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(LIST_LIMIT);
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapAppDay);
  },

  /** The app came to the foreground on `date`. Idempotent, and safe to replay. */
  async recordOpen(date: ISODateString, at: string): Promise<void> {
    const { error } = await supabase.rpc('record_app_open', { p_date: date, p_at: at });
    if (error) throw new Error(error.message);
  },

  /** "Nothing more to log for this day." The earliest closing stands. */
  async close(date: ISODateString, at: string): Promise<void> {
    const { error } = await supabase.rpc('close_app_day', { p_date: date, p_at: at });
    if (error) throw new Error(error.message);
  },

  /** Undo a closing. The open times stay — they are an observation, not a claim. */
  async reopen(date: ISODateString): Promise<void> {
    const { error } = await supabase.rpc('reopen_app_day', { p_date: date });
    if (error) throw new Error(error.message);
  },
};
