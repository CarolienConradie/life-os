import type { Reflection } from '@/types';
import type { ReflectionRow } from '@/types/database';

import { saveIfNotStale } from './conditionalUpdate';
import { listAll } from './listAll';
import { mapReflection } from './mappers';

const TABLE = 'reflections';

export const reflectionService = {
  async list(userId: string): Promise<Reflection[]> {
    const rows = await listAll<ReflectionRow>(TABLE, userId, {
      column: 'date',
      ascending: false,
    });
    return rows.map(mapReflection);
  },

  /**
   * Save by (user_id, date): one reflection per day. The client id is
   * deliberately *not* sent: on a conflict the row keeps its existing PK, so
   * re-saving a day never churns the server row's identity. A fresh insert
   * gets a server-generated id, which the response returns to the store.
   *
   * Refused when the server's copy was written later than this one, and what
   * comes back is then that copy.
   */
  async upsert(input: Reflection): Promise<Reflection> {
    const recordedAt = input.recordedAt ?? new Date().toISOString();
    return saveIfNotStale<ReflectionRow, Reflection>(TABLE, {
      entity: 'reflection',
      recordId: input.date,
      key: {
        user_id: input.userId,
        date: input.date,
      },
      values: {
        intention_lived: input.intentionLived ?? null,
        went_well: input.wentWell,
        challenged: input.challenged,
        learned: input.learned,
        note: input.note ?? null,
        recorded_at: recordedAt,
        timezone: input.timezone ?? null,
        created_at: input.createdAt,
      },
      editedAt: input.updatedAt ?? recordedAt,
      map: mapReflection,
    });
  },
};
