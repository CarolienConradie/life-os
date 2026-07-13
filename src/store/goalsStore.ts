import { create } from 'zustand';

import { goalsService } from '@/services/goalsService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import { useSyncQueue } from '@/services/syncQueue';
import type { Goal, GoalHorizon, GoalStatus, GoalType } from '@/types';
import { createId, mergeByUpdatedAt, splitPending } from '@/utils';

import { useAuthStore } from './authStore';
import { memoSelector } from './selectorCache';

export interface NewGoalInput {
  title: string;
  description?: string;
  type: GoalType;
  horizon: GoalHorizon;
  valueId?: string;
  parentGoalId?: string;
  targetDate?: string;
  milestones: { title: string }[];
}

interface GoalsState {
  goals: Goal[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (input: NewGoalInput) => Promise<void>;
  update: (id: string, patch: Partial<Goal>) => Promise<void>;
  addMilestone: (goalId: string, title: string) => Promise<void>;
  toggleMilestone: (goalId: string, milestoneId: string) => Promise<void>;
  removeMilestone: (goalId: string, milestoneId: string) => Promise<void>;
  toggleLinkedTask: (goalId: string, taskId: string) => Promise<void>;
  toggleLinkedHabit: (goalId: string, habitId: string) => Promise<void>;
  setStatus: (goalId: string, status: GoalStatus) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

function persist(goals: Goal[]) {
  void cache.set(StorageKeys.goals, goals);
}

function mutateGoal(get: () => GoalsState, id: string, fn: (g: Goal) => Goal): Goal | null {
  const goal = get().goals.find((g) => g.id === id);
  return goal ? fn(goal) : null;
}

export const useGoalsStore = create<GoalsState>((set, get) => ({
  goals: [],
  loaded: false,

  async load() {
    const cached = await cache.get<Goal[]>(StorageKeys.goals);
    if (cached) set({ goals: cached, loaded: true });

    const uid = userId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    try {
      const remote = await goalsService.list(uid);
      const { pending } = splitPending(remote, get().goals);
      void pending; // sync engine drains queued creates
      const merged = mergeByUpdatedAt(get().goals, remote);
      set({ goals: merged, loaded: true });
      persist(merged);
    } catch {
      set({ loaded: true });
    }
  },

  async add(input) {
    const uid = userId();
    const now = new Date().toISOString();
    const goal: Goal = {
      id: createId('goal'),
      userId: uid ?? 'local',
      title: input.title.trim(),
      description: input.description?.trim() || undefined,
      type: input.type,
      horizon: input.horizon,
      valueId: input.valueId,
      parentGoalId: input.parentGoalId,
      targetDate: input.targetDate,
      milestones: input.milestones
        .filter((m) => m.title.trim())
        .map((m) => ({ id: createId('ms'), title: m.title.trim(), completed: false })),
      linkedTaskIds: [],
      linkedHabitIds: [],
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    const next = [goal, ...get().goals];
    set({ goals: next });
    persist(next);

    if (uid && isSupabaseConfigured) {
      try {
        const saved = await goalsService.create(goal);
        set({ goals: get().goals.map((g) => (g.id === goal.id ? saved : g)) });
        persist(get().goals);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'goals',
          kind: 'create',
          recordId: goal.id,
          userId: uid,
          payload: goal as unknown as Record<string, unknown>,
        });
      }
    }
  },

  async update(id, patch) {
    const next = get().goals.map((g) =>
      g.id === id ? { ...g, ...patch, updatedAt: new Date().toISOString() } : g,
    );
    set({ goals: next });
    persist(next);
    const uid = userId();
    if (isSupabaseConfigured && uid) {
      try {
        await goalsService.update(id, patch);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'goals',
          kind: 'update',
          recordId: id,
          userId: uid,
          payload: patch as unknown as Record<string, unknown>,
        });
      }
    }
  },

  async addMilestone(goalId, title) {
    const goal = mutateGoal(get, goalId, (g) => ({
      ...g,
      milestones: [...g.milestones, { id: createId('ms'), title: title.trim(), completed: false }],
    }));
    if (goal) await get().update(goalId, { milestones: goal.milestones });
  },

  async toggleMilestone(goalId, milestoneId) {
    const goal = mutateGoal(get, goalId, (g) => ({
      ...g,
      milestones: g.milestones.map((m) =>
        m.id === milestoneId
          ? {
              ...m,
              completed: !m.completed,
              completedAt: !m.completed ? new Date().toISOString() : null,
            }
          : m,
      ),
    }));
    if (goal) await get().update(goalId, { milestones: goal.milestones });
  },

  async removeMilestone(goalId, milestoneId) {
    const goal = mutateGoal(get, goalId, (g) => ({
      ...g,
      milestones: g.milestones.filter((m) => m.id !== milestoneId),
    }));
    if (goal) await get().update(goalId, { milestones: goal.milestones });
  },

  async toggleLinkedTask(goalId, taskId) {
    const goal = mutateGoal(get, goalId, (g) => ({
      ...g,
      linkedTaskIds: g.linkedTaskIds.includes(taskId)
        ? g.linkedTaskIds.filter((id) => id !== taskId)
        : [...g.linkedTaskIds, taskId],
    }));
    if (goal) await get().update(goalId, { linkedTaskIds: goal.linkedTaskIds });
  },

  async toggleLinkedHabit(goalId, habitId) {
    const goal = mutateGoal(get, goalId, (g) => ({
      ...g,
      linkedHabitIds: g.linkedHabitIds.includes(habitId)
        ? g.linkedHabitIds.filter((id) => id !== habitId)
        : [...g.linkedHabitIds, habitId],
    }));
    if (goal) await get().update(goalId, { linkedHabitIds: goal.linkedHabitIds });
  },

  async setStatus(goalId, status) {
    await get().update(goalId, {
      status,
      completedAt: status === 'completed' ? new Date().toISOString() : null,
    });
  },

  async remove(id) {
    // Mirror the DB's ON DELETE SET NULL: orphan any children locally so they
    // don't keep pointing at a goal that no longer exists.
    const next = get()
      .goals.filter((g) => g.id !== id)
      .map((g) => (g.parentGoalId === id ? { ...g, parentGoalId: undefined } : g));
    set({ goals: next });
    persist(next);
    const uid = userId();
    if (isSupabaseConfigured && uid) {
      try {
        await goalsService.remove(id);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'goals',
          kind: 'delete',
          recordId: id,
          userId: uid,
          payload: {},
        });
      }
    }
  },
}));

// ── Selectors ────────────────────────────────────────────────────────────────
export const selectActiveGoals = memoSelector(
  (s: GoalsState) => s.goals,
  (s: GoalsState) => s.goals.filter((g) => g.status === 'active'),
);
export const selectGoalById = (id: string) => (s: GoalsState) =>
  s.goals.find((g) => g.id === id) ?? null;
