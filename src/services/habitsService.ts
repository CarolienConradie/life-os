import type { Habit } from '@/types';
import type { HabitRow } from '@/types/database';

import { updateIfNotStale } from './conditionalUpdate';
import { listAll } from './listAll';
import { mapHabit } from './mappers';
import { supabase } from './supabase';

const TABLE = 'habits';

export const habitsService = {
  async list(userId: string): Promise<Habit[]> {
    const rows = await listAll<HabitRow>(TABLE, userId, {
      column: 'created_at',
      ascending: true,
    });
    return rows.map(mapHabit);
  },

  async create(input: Habit): Promise<Habit> {
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        // id passed through — client generates a valid UUID v4 so the id is
        // consistent regardless of direct or sync-engine retry.
        id: input.id,
        user_id: input.userId,
        name: input.name,
        description: input.description ?? null,
        icon: input.icon,
        color: input.color,
        category: input.category,
        cadence: input.cadence,
        target_per_period: input.targetPerPeriod,
        unit: input.unit ?? null,
        completed_dates: input.completedDates,
        skips: input.skips ?? [],
        completion_log: input.completionLog ?? [],
        // Sent only for a measured habit, so creating an ordinary one never
        // names a column a database before 0051 does not have.
        ...(input.measure && { measure: input.measure, amount_log: input.amountLog ?? [] }),
        ...(input.sortIndex !== undefined && { sort_index: input.sortIndex }),
        ...(input.pauses?.length && { pauses: input.pauses }),
        ...(input.scheduleLog?.length && { schedule_log: input.scheduleLog }),
        // A create is also how an undone delete comes back, so it carries all
        // the habit holds: without these the notes were gone after an undo.
        ...(input.notes && Object.keys(input.notes).length > 0 && { notes: input.notes }),
        ...(input.timerStartedAt && { timer_started_at: input.timerStartedAt }),
        // Only a quit habit names the 0055 columns; a build habit's defaults
        // are the database's own.
        // Only a habit with its own start or end names the 0059 columns.
        ...(input.startDate && { start_date: input.startDate }),
        ...(input.endDate && { end_date: input.endDate }),
        ...(input.kind === 'quit' && {
          kind: 'quit',
          allowance: input.allowance ?? 0,
          slip_log: input.slipLog ?? [],
        }),
        schedule_days: input.scheduleDays ?? null,
        interval_days: input.intervalDays ?? null,
        interval_start_date: input.intervalStartDate ?? null,
        month_day: input.monthDay ?? null,
        nth_week: input.nthWeek ?? null,
        nth_weekday: input.nthWeekday ?? null,
        reminder_enabled: input.reminderEnabled,
        reminder_time: input.reminderTime ?? null,
        reminder_weekday: input.reminderWeekday ?? null,
        archived: input.archived,
        created_at: input.createdAt,
        updated_at: input.updatedAt,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapHabit(data);
  },

  async update(id: string, patch: Partial<Habit>): Promise<Habit> {
    // The moment the edit was made, not the moment it is sent. A write
    // queued offline on Monday and flushed on Friday must not claim Friday:
    // see services/conditionalUpdate.ts.
    const editedAt = patch.updatedAt ?? new Date().toISOString();
    const payload: Record<string, unknown> = { updated_at: editedAt };
    if ('name' in patch) payload.name = patch.name;
    if ('description' in patch) payload.description = patch.description ?? null;
    if ('icon' in patch) payload.icon = patch.icon;
    if ('color' in patch) payload.color = patch.color;
    if ('category' in patch) payload.category = patch.category;
    if ('cadence' in patch) payload.cadence = patch.cadence;
    if ('targetPerPeriod' in patch) payload.target_per_period = patch.targetPerPeriod;
    if ('unit' in patch) payload.unit = patch.unit ?? null;
    if ('completedDates' in patch) payload.completed_dates = patch.completedDates;
    if ('skips' in patch) payload.skips = patch.skips ?? [];
    if ('completionLog' in patch) payload.completion_log = patch.completionLog ?? [];
    if ('measure' in patch) payload.measure = patch.measure ?? null;
    if ('amountLog' in patch) payload.amount_log = patch.amountLog ?? [];
    if ('sortIndex' in patch) payload.sort_index = patch.sortIndex ?? null;
    if ('pauses' in patch) payload.pauses = patch.pauses ?? [];
    if ('scheduleLog' in patch) payload.schedule_log = patch.scheduleLog ?? [];
    if ('kind' in patch) payload.kind = patch.kind ?? 'build';
    if ('allowance' in patch) payload.allowance = patch.allowance ?? null;
    if ('slipLog' in patch) payload.slip_log = patch.slipLog ?? [];
    // Only a start or a stop names the 0056 column.
    if ('timerStartedAt' in patch) payload.timer_started_at = patch.timerStartedAt ?? null;
    if ('notes' in patch) payload.notes = patch.notes ?? {};
    if ('startDate' in patch) payload.start_date = patch.startDate ?? null;
    if ('endDate' in patch) payload.end_date = patch.endDate ?? null;
    if ('scheduleDays' in patch) payload.schedule_days = patch.scheduleDays ?? null;
    if ('intervalDays' in patch) payload.interval_days = patch.intervalDays ?? null;
    if ('intervalStartDate' in patch) payload.interval_start_date = patch.intervalStartDate ?? null;
    if ('monthDay' in patch) payload.month_day = patch.monthDay ?? null;
    if ('nthWeek' in patch) payload.nth_week = patch.nthWeek ?? null;
    if ('nthWeekday' in patch) payload.nth_weekday = patch.nthWeekday ?? null;
    if ('reminderEnabled' in patch) payload.reminder_enabled = patch.reminderEnabled;
    if ('reminderTime' in patch) payload.reminder_time = patch.reminderTime ?? null;
    if ('reminderWeekday' in patch) payload.reminder_weekday = patch.reminderWeekday ?? null;
    if ('archived' in patch) payload.archived = patch.archived;

    const { row } = await updateIfNotStale<HabitRow>(TABLE, id, payload, editedAt, {
      entity: 'habits',
      edit: patch as Record<string, unknown>,
    });
    return mapHabit(row);
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};
