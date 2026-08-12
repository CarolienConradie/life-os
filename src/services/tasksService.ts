import type { Task } from '@/types';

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
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        id: input.id,
        user_id: input.userId,
        title: input.title,
        description: input.description ?? null,
        category: input.category,
        priority: input.priority,
        recurrence: input.recurrence,
        due_date: input.dueDate ?? null,
        due_time: input.dueTime ?? null,
        reminder_enabled: input.reminderEnabled ?? false,
        completed: input.completed,
        completed_at: input.completedAt ?? null,
        completion_log: input.completionLog ?? [],
        steps: [],
        tags: input.tags ?? [],
        estimate_minutes: input.estimateMinutes ?? null,
        recurrence_days: input.recurrenceDays ?? null,
        recurrence_anchor_day: input.recurrenceAnchorDay ?? null,
        sort_index: input.sortIndex ?? null,
        overrides: input.overrides ?? {},
        created_at: input.createdAt,
        updated_at: input.updatedAt,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapTask(data);
  },

  async update(id: string, patch: Partial<Task>): Promise<Task> {
    const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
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
    if ('estimateMinutes' in patch) payload.estimate_minutes = patch.estimateMinutes ?? null;
    if ('recurrenceDays' in patch) payload.recurrence_days = patch.recurrenceDays ?? null;
    if ('recurrenceAnchorDay' in patch)
      payload.recurrence_anchor_day = patch.recurrenceAnchorDay ?? null;
    if ('sortIndex' in patch) payload.sort_index = patch.sortIndex ?? null;
    if ('overrides' in patch) payload.overrides = patch.overrides ?? {};

    const { data, error } = await supabase
      .from(TABLE)
      .update(payload)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapTask(data);
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};
