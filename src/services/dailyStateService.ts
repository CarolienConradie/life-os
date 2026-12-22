import type { DailyStateCheckIn } from '@/types';
import type { DailyStateCheckInRow } from '@/types/database';

import { saveIfNotStale } from './conditionalUpdate';
import { listAll } from './listAll';
import { mapDailyState } from './mappers';

const TABLE = 'daily_state_checkins';

export const dailyStateService = {
  async list(userId: string): Promise<DailyStateCheckIn[]> {
    const rows = await listAll<DailyStateCheckInRow>(TABLE, userId, {
      column: 'event_date',
      ascending: false,
    });
    return rows.map(mapDailyState);
  },

  /**
   * Save by `(user_id, event_date, slot)` — one check-in per slot per day.
   *
   * The client id is deliberately *not* sent, matching morningService /
   * reflectionService: on a conflict the row keeps its existing PK, so
   * re-answering a slot never churns the server row's identity. A fresh insert
   * gets a server-generated id, which the response returns to the store.
   *
   * Measures are written as `?? null` rather than omitted: a cleared answer
   * must actually clear the column, and every one of these keys is a real
   * column, so there is nothing here for `mergeRemoteRow` to have to protect.
   *
   * Refused when the server's copy was written later than this one, and what
   * comes back is then that copy.
   */
  async upsert(input: DailyStateCheckIn): Promise<DailyStateCheckIn> {
    return saveIfNotStale<DailyStateCheckInRow, DailyStateCheckIn>(TABLE, {
      entity: 'dailyState',
      recordId: `${input.eventDate}#${input.slot}`,
      key: {
        user_id: input.userId,
        event_date: input.eventDate,
        slot: input.slot,
      },
      values: {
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
      editedAt: input.updatedAt,
      map: mapDailyState,
    });
  },
};
