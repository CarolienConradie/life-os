import type { Habit } from '@/types';

import { mapHabit } from './mappers';
import { supabase } from './supabase';

const TABLE = 'habits';

export const habitsService = {
  async list(userId: string): Promise<Habit[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapHabit);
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
        schedule_days: input.scheduleDays ?? null,
        interval_days: input.intervalDays ?? null,
        interval_start_date: input.intervalStartDate ?? null,
        month_day: input.monthDay ?? null,
        nth_week: input.nthWeek ?? null,
        nth_weekday: input.nthWeekday ?? null,
        // `linked_goal_ids` is `uuid[] not null default '{}'` — sending an
        // explicit null fails with 23502 for every habit that links no goals,
        // which is most of them. The empty array is the "no links" value.
        linked_goal_ids: input.linkedGoalIds ?? [],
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
    const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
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
    if ('scheduleDays' in patch) payload.schedule_days = patch.scheduleDays ?? null;
    if ('intervalDays' in patch) payload.interval_days = patch.intervalDays ?? null;
    if ('intervalStartDate' in patch) payload.interval_start_date = patch.intervalStartDate ?? null;
    if ('monthDay' in patch) payload.month_day = patch.monthDay ?? null;
    if ('nthWeek' in patch) payload.nth_week = patch.nthWeek ?? null;
    if ('nthWeekday' in patch) payload.nth_weekday = patch.nthWeekday ?? null;
    if ('linkedGoalIds' in patch) payload.linked_goal_ids = patch.linkedGoalIds ?? [];
    if ('reminderEnabled' in patch) payload.reminder_enabled = patch.reminderEnabled;
    if ('reminderTime' in patch) payload.reminder_time = patch.reminderTime ?? null;
    if ('reminderWeekday' in patch) payload.reminder_weekday = patch.reminderWeekday ?? null;
    if ('archived' in patch) payload.archived = patch.archived;

    const { data, error } = await supabase
      .from(TABLE)
      .update(payload)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapHabit(data);
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};
