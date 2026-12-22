import type { MorningEntry } from '@/types';
import type { MorningEntryRow } from '@/types/database';

import { saveIfNotStale } from './conditionalUpdate';
import { listAll } from './listAll';
import { mapMorning } from './mappers';

const TABLE = 'morning_entries';

export const morningService = {
  async list(userId: string): Promise<MorningEntry[]> {
    const rows = await listAll<MorningEntryRow>(TABLE, userId, {
      column: 'date',
      ascending: false,
    });
    return rows.map(mapMorning);
  },

  /**
   * Save by (user_id, date): one morning entry per day. The client id is
   * deliberately *not* sent: on a conflict the row keeps its existing PK, so
   * re-saving a day never churns the server row's identity. A fresh insert
   * gets a server-generated id, which the response returns to the store.
   *
   * Refused when the server's copy was written later than this one, and what
   * comes back is then that copy.
   */
  async upsert(input: MorningEntry): Promise<MorningEntry> {
    const recordedAt = input.recordedAt ?? new Date().toISOString();
    return saveIfNotStale<MorningEntryRow, MorningEntry>(TABLE, {
      entity: 'morning',
      recordId: input.date,
      key: {
        user_id: input.userId,
        date: input.date,
      },
      values: {
        gratitude_list: input.gratitudeList,
        affirmations_used: input.affirmationsUsed,
        custom_affirmations: input.customAffirmations,
        daily_intention: input.dailyIntention,
        // When it was written, and where — distinct from `date`, which is the
        // day it is *about* (they diverge on a catch-up entry).
        recorded_at: recordedAt,
        timezone: input.timezone ?? null,
        created_at: input.createdAt,
      },
      editedAt: input.updatedAt ?? recordedAt,
      map: mapMorning,
    });
  },
};
