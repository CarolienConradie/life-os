import type { DailyStateCheckIn } from '@/types';

import { mapDailyState } from './mappers';
import { supabase } from './supabase';

const TABLE = 'daily_state_checkins';

/** ~2 years of twice-daily check-ins. Baseline analysis reads the whole series,
 *  so this is generous on purpose — it is a small table. */
const LIST_LIMIT = 1500;

export const dailyStateService = {
  async list(userId: string): Promise<DailyStateCheckIn[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('event_date', { ascending: false })
      .limit(LIST_LIMIT);
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapDailyState);
  },

  /**
   * Upsert by `(user_id, event_date, slot)` — one check-in per slot per day.
   *
   * The client id is deliberately *not* sent, matching morningService /
   * reflectionService: on a conflict the row keeps its existing PK, so
   * re-answering a slot never churns the server row's identity. A fresh insert
   * gets a server-generated id, which the response returns to the store.
   *
   * Measures are written as `?? null` rather than omitted: a cleared answer
   * must actually clear the column, and every one of these keys is a real
   * column, so there is nothing here for `mergeRemoteRow` to have to protect.
   */
  async upsert(input: DailyStateCheckIn): Promise<DailyStateCheckIn> {
    const { data, error } = await supabase
      .from(TABLE)
      .upsert(
        {
          user_id: input.userId,
          event_date: input.eventDate,
          slot: input.slot,
          recorded_at: input.recordedAt,
          timezone: input.timezone ?? null,
          source: input.source,
          duration_ms: input.durationMs ?? null,
          mood: input.mood ?? null,
          energy: input.energy ?? null,
          stress: input.stress ?? null,
          anxiety: input.anxiety ?? null,
          connection: input.connection ?? null,
          motivation: input.motivation ?? null,
          sleep_quality: input.sleepQuality ?? null,
          restedness: input.restedness ?? null,
          loneliness: input.loneliness ?? null,
          life_satisfaction: input.lifeSatisfaction ?? null,
          self_efficacy: input.selfEfficacy ?? null,
          self_trust: input.selfTrust ?? null,
          agency: input.agency ?? null,
          meaning: input.meaning ?? null,
          note: input.note ?? null,
          created_at: input.createdAt,
        },
        { onConflict: 'user_id,event_date,slot' },
      )
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapDailyState(data);
  },
};
