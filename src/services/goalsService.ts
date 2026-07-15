import type { Goal } from '@/types';

import { mapGoal } from './mappers';
import { supabase } from './supabase';

const TABLE = 'goals';

export const goalsService = {
  async list(userId: string): Promise<Goal[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapGoal);
  },

  async create(input: Goal): Promise<Goal> {
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        // id passed through — client generates a valid UUID v4 so the id is
        // consistent regardless of direct or sync-engine retry.
        id: input.id,
        user_id: input.userId,
        title: input.title,
        description: input.description ?? null,
        type: input.type,
        horizon: input.horizon,
        value_id: input.valueId ?? null,
        parent_goal_id: input.parentGoalId ?? null,
        target_date: input.targetDate ?? null,
        milestones: input.milestones,
        linked_task_ids: input.linkedTaskIds,
        linked_habit_ids: input.linkedHabitIds,
        status: input.status,
        completed_at: input.completedAt ?? null,
        created_at: input.createdAt,
        updated_at: input.updatedAt,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapGoal(data);
  },

  async update(id: string, patch: Partial<Goal>): Promise<Goal> {
    const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if ('title' in patch) payload.title = patch.title;
    if ('description' in patch) payload.description = patch.description ?? null;
    if ('type' in patch) payload.type = patch.type;
    if ('horizon' in patch) payload.horizon = patch.horizon;
    if ('valueId' in patch) payload.value_id = patch.valueId ?? null;
    if ('parentGoalId' in patch) payload.parent_goal_id = patch.parentGoalId ?? null;
    if ('targetDate' in patch) payload.target_date = patch.targetDate ?? null;
    if ('milestones' in patch) payload.milestones = patch.milestones;
    if ('linkedTaskIds' in patch) payload.linked_task_ids = patch.linkedTaskIds;
    if ('linkedHabitIds' in patch) payload.linked_habit_ids = patch.linkedHabitIds;
    if ('status' in patch) payload.status = patch.status;
    if ('completedAt' in patch) payload.completed_at = patch.completedAt ?? null;

    const { data, error } = await supabase
      .from(TABLE)
      .update(payload)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapGoal(data);
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};
