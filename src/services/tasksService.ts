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
        // id is now passed through — client generates a valid UUID v4 so the
        // id is consistent regardless of direct or sync-engine retry.
        id: input.id,
        user_id: input.userId,
        title: input.title,
        description: input.description ?? null,
        category: input.category,
        priority: input.priority,
        recurrence: input.recurrence,
        due_date: input.dueDate ?? null,
        completed: input.completed,
        completed_at: input.completedAt ?? null,
        created_at: input.createdAt,
        updated_at: input.updatedAt,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapTask(data);
  },

  async update(id: string, patch: Partial<Task>): Promise<Task> {
    // Write only keys present in the patch so a partial update (e.g. toggling
    // completion) never clobbers untouched columns. Presence is checked with
    // `in` rather than `!== undefined` so a field can be explicitly *cleared*
    // (e.g. removing a due date) by passing it as undefined.
    const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if ('title' in patch) payload.title = patch.title;
    if ('description' in patch) payload.description = patch.description ?? null;
    if ('category' in patch) payload.category = patch.category;
    if ('priority' in patch) payload.priority = patch.priority;
    if ('recurrence' in patch) payload.recurrence = patch.recurrence;
    if ('dueDate' in patch) payload.due_date = patch.dueDate ?? null;
    if ('completed' in patch) payload.completed = patch.completed;
    if ('completedAt' in patch) payload.completed_at = patch.completedAt ?? null;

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
