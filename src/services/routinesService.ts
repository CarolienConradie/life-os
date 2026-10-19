import type { Routine } from '@/types';
import type { RoutineRow } from '@/types/database';

import { updateIfNotStale } from './conditionalUpdate';
import { mapRoutine } from './mappers';
import { supabase } from './supabase';

const TABLE = 'routines';

export const routinesService = {
  async list(userId: string): Promise<Routine[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapRoutine);
  },

  async create(input: Routine): Promise<Routine> {
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        // id passed through — client generates a valid UUID v4 so the id is
        // consistent regardless of direct or sync-engine retry.
        id: input.id,
        user_id: input.userId,
        name: input.name,
        type: input.type,
        days: input.days ?? [],
        steps: input.steps,
        completed_step_ids: input.completedStepIds,
        skipped_step_ids: input.skippedStepIds ?? [],
        step_log: input.stepLog ?? [],
        start_log: input.startLog ?? [],
        swap_log: input.swapLog ?? [],
        last_completed_on: input.lastCompletedOn ?? null,
        skipped_on: input.skippedOn ?? null,
        skipped_dates: input.skippedDates ?? [],
        completed_dates: input.completedDates ?? [],
        started_at: input.startedAt ?? null,
        backup_routine_id: input.backupRoutineId ?? null,
        duration_minutes: input.durationMinutes ?? null,
        // Named only when set: a routine with no time of its own syncs against
        // a database before migration 0061, one with a time needs it.
        ...(input.startTime && { start_time: input.startTime }),
        ...(input.doneBy && { done_by: input.doneBy }),
        // The same for on demand (0062): named only when it is.
        ...(input.onDemand && { on_demand: true }),
        // And its reminder (0063): named only when it has one of its own.
        ...(input.reminder && { reminder: input.reminder }),
        // And why it was skipped (0064): named only when there is a reason.
        ...(input.skipLog?.length && { skip_log: input.skipLog }),
        active: input.active,
        created_at: input.createdAt,
        updated_at: input.updatedAt,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapRoutine(data);
  },

  async update(id: string, patch: Partial<Routine>): Promise<Routine> {
    // The moment the edit was made, not the moment it is sent. A write
    // queued offline on Monday and flushed on Friday must not claim Friday:
    // see services/conditionalUpdate.ts.
    const editedAt = patch.updatedAt ?? new Date().toISOString();
    const payload: Record<string, unknown> = { updated_at: editedAt };
    if ('name' in patch) payload.name = patch.name;
    if ('type' in patch) payload.type = patch.type;
    if ('days' in patch) payload.days = patch.days ?? [];
    if ('steps' in patch) payload.steps = patch.steps;
    if ('completedStepIds' in patch) payload.completed_step_ids = patch.completedStepIds;
    if ('skippedStepIds' in patch) payload.skipped_step_ids = patch.skippedStepIds ?? [];
    if ('stepLog' in patch) payload.step_log = patch.stepLog ?? [];
    if ('startLog' in patch) payload.start_log = patch.startLog ?? [];
    if ('swapLog' in patch) payload.swap_log = patch.swapLog ?? [];
    if ('lastCompletedOn' in patch) payload.last_completed_on = patch.lastCompletedOn ?? null;
    if ('skippedOn' in patch) payload.skipped_on = patch.skippedOn ?? null;
    if ('skippedDates' in patch) payload.skipped_dates = patch.skippedDates ?? [];
    if ('completedDates' in patch) payload.completed_dates = patch.completedDates ?? [];
    if ('startedAt' in patch) payload.started_at = patch.startedAt ?? null;
    if ('backupRoutineId' in patch) payload.backup_routine_id = patch.backupRoutineId ?? null;
    if ('durationMinutes' in patch) payload.duration_minutes = patch.durationMinutes ?? null;
    if ('startTime' in patch) payload.start_time = patch.startTime ?? null;
    if ('doneBy' in patch) payload.done_by = patch.doneBy ?? null;
    if ('onDemand' in patch) payload.on_demand = !!patch.onDemand;
    if ('reminder' in patch) payload.reminder = patch.reminder ?? null;
    if ('skipLog' in patch) payload.skip_log = patch.skipLog?.length ? patch.skipLog : null;
    if ('active' in patch) payload.active = patch.active;

    const { row } = await updateIfNotStale<RoutineRow>(TABLE, id, payload, editedAt, {
      entity: 'routines',
      edit: patch as Record<string, unknown>,
    });
    return mapRoutine(row);
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};
