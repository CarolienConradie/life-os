import type { UiEvent } from '@/types';

import { supabase } from './supabase';

const TABLE = 'ui_events';

/**
 * How the app itself is used: screen views and a few named taps (migration
 * 0071). Write-only from the app — `usageLog` gathers events into one outbox op
 * and this sends the lot as one request.
 *
 * An upsert that ignores duplicates rather than an insert. A batch whose
 * response was lost to a dropped connection is sent again, and may have had
 * events added since; the ones that already landed are skipped and the rest
 * still go in. A plain insert would fail the whole batch on its first duplicate.
 */
export const uiEventsService = {
  async insert(events: UiEvent[]): Promise<void> {
    if (events.length === 0) return;
    const { error } = await supabase.from(TABLE).upsert(
      events.map((e) => ({
        id: e.id,
        user_id: e.userId,
        occurred_at: e.occurredAt,
        kind: e.kind,
        name: e.name,
        duration_ms: e.durationMs ?? null,
        device: e.device,
      })),
      { onConflict: 'id', ignoreDuplicates: true },
    );
    if (error) throw new Error(error.message);
  },
};
