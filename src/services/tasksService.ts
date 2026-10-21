import type { Task } from '@/types';
import type { TaskRow } from '@/types/database';

import { updateIfNotStale } from './conditionalUpdate';
import { mapTask } from './mappers';
import { supabase } from './supabase';

const TABLE = 'tasks';

export const tasksService = {
  async list(userId: string): Promise<Task[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapTask);
  },

  async create(input: Task): Promise<Task> {
    // Only the columns this task actually uses are sent.
    //
    // This used to write every column unconditionally, which made a single
    // missing column (an unapplied migration) reject the whole insert — so no
    // task could sync at all, silently, while every other entity kept working.
    // Optional fields are omitted when unset, so a task that doesn't use a
    // newer field is unaffected by whether its column exists yet.
    const row: Record<string, unknown> = {
      id: input.id,
      user_id: input.userId,
      title: input.title,
      category: input.category,
      priority: input.priority,
      recurrence: input.recurrence,
      completed: input.completed,
      created_at: input.createdAt,
      updated_at: input.updatedAt,
    };
    if (input.description !== undefined) row.description = input.description;
    if (input.dueDate !== undefined) row.due_date = input.dueDate;
    if (input.completedAt != null) row.completed_at = input.completedAt;
    if (input.completionLog?.length) row.completion_log = input.completionLog;
    if (input.dueTime !== undefined) row.due_time = input.dueTime;
    if (input.reminderEnabled) row.reminder_enabled = input.reminderEnabled;
    if (input.tags?.length) row.tags = input.tags;
    if (input.steps?.length) row.steps = input.steps;
    // Named only when moved (0066), so a task never moved syncs against a
    // database before the migration.
    if (input.moves?.length) row.moves = input.moves;
    // Named only when there is one (0067), like moves.
    if (input.recurrenceRule) row.recurrence_rule = input.recurrenceRule;
    // Named only when there's more than "at the time" (0068).
    if (input.reminders) row.reminders = input.reminders;
    // Named only when in one (0069).
    if (input.section) row.section = input.section;
    if (input.estimateMinutes !== undefined) row.estimate_minutes = input.estimateMinutes;
    if (input.recurrenceDays?.length) row.recurrence_days = input.recurrenceDays;
    if (input.recurrenceAnchorDay !== undefined)
      row.recurrence_anchor_day = input.recurrenceAnchorDay;
    if (input.sortIndex !== undefined) row.sort_index = input.sortIndex;
    if (input.overrides && Object.keys(input.overrides).length > 0) row.overrides = input.overrides;
    // Named only when used (0065), so a task neither planned nor parked syncs
    // against a database before the migration.
    if (input.plannedOn) row.planned_on = input.plannedOn;
    if (input.someday) row.someday = true;

    const { data, error } = await supabase.from(TABLE).insert(row).select('*').single();
    if (error) throw new Error(error.message);
    return mapTask(data);
  },

  async update(id: string, patch: Partial<Task>): Promise<Task> {
    // The moment the edit was made, not the moment it is sent. A write
    // queued offline on Monday and flushed on Friday must not claim Friday:
    // see services/conditionalUpdate.ts.
    const editedAt = patch.updatedAt ?? new Date().toISOString();
    const payload: Record<string, unknown> = { updated_at: editedAt };
    if ('title' in patch) payload.title = patch.title;
    if ('description' in patch) payload.description = patch.description ?? null;
    if ('category' in patch) payload.category = patch.category;
    if ('priority' in patch) payload.priority = patch.priority;
    if ('recurrence' in patch) payload.recurrence = patch.recurrence;
    if ('dueDate' in patch) payload.due_date = patch.dueDate ?? null;
    if ('dueTime' in patch) payload.due_time = patch.dueTime ?? null;
    if ('reminderEnabled' in patch) payload.reminder_enabled = patch.reminderEnabled ?? false;
    if ('completed' in patch) payload.completed = patch.completed;
    if ('completedAt' in patch) payload.completed_at = patch.completedAt ?? null;
    if ('completionLog' in patch) payload.completion_log = patch.completionLog ?? [];
    if ('tags' in patch) payload.tags = patch.tags ?? [];
    if ('steps' in patch) payload.steps = patch.steps ?? [];
    if ('moves' in patch) payload.moves = patch.moves ?? [];
    if ('recurrenceRule' in patch) payload.recurrence_rule = patch.recurrenceRule ?? null;
    if ('reminders' in patch) payload.reminders = patch.reminders ?? null;
    if ('section' in patch) payload.section = patch.section || null;
    if ('estimateMinutes' in patch) payload.estimate_minutes = patch.estimateMinutes ?? null;
    // `recurrence_days` is NOT NULL with a '{}' default. An explicit null
    // overrides the default and is rejected (23502), which silently blocked
    // every task write for a non-custom recurrence. Clearing it means "no
    // specific days" — an empty array, not null.
    if ('recurrenceDays' in patch) payload.recurrence_days = patch.recurrenceDays ?? [];
    if ('recurrenceAnchorDay' in patch)
      payload.recurrence_anchor_day = patch.recurrenceAnchorDay ?? null;
    if ('sortIndex' in patch) payload.sort_index = patch.sortIndex ?? null;
    if ('overrides' in patch) payload.overrides = patch.overrides ?? {};
    if ('plannedOn' in patch) payload.planned_on = patch.plannedOn ?? null;
    if ('someday' in patch) payload.someday = !!patch.someday;

    const { row } = await updateIfNotStale<TaskRow>(TABLE, id, payload, editedAt, {
      entity: 'tasks',
      edit: patch as Record<string, unknown>,
    });
    return mapTask(row);
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};
