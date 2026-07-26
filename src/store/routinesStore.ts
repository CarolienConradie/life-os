import { create } from 'zustand';

import { activeRoutineType } from '@/constants/routines';
import { routinesService } from '@/services/routinesService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import { useSyncQueue } from '@/services/syncQueue';
import type { Routine, RoutineStep, RoutineType } from '@/types';
import { createId, mergeByUpdatedAt, splitPending, todayISO } from '@/utils';

import { useAuthStore } from './authStore';
import { memoSelectorByDay } from './selectorCache';

export interface DraftStep {
  title: string;
  timeBlock?: string;
  durationMinutes?: number;
}

export interface NewRoutineInput {
  name: string;
  type: RoutineType;
  days?: number[];
  steps: DraftStep[];
}

interface RoutinesState {
  routines: Routine[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (input: NewRoutineInput) => Promise<void>;
  update: (id: string, patch: Partial<Routine>) => Promise<void>;
  saveSteps: (id: string, steps: RoutineStep[]) => Promise<void>;
  reorderSteps: (id: string, orderedStepIds: string[]) => Promise<void>;
  toggleStep: (routineId: string, stepId: string) => Promise<void>;
  /** Toggle a step's skipped state. Skipping counts as "handled" (advances the
   *  routine) and clears any completion for the step; skipping again unskips. */
  skipStep: (routineId: string, stepId: string) => Promise<void>;
  resetCompletion: (id: string) => Promise<void>;
  skipToday: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Reinserts a previously-removed routine (used by the undo toast). */
  restore: (routine: Routine) => Promise<void>;
}

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

function persist(routines: Routine[]) {
  void cache.set(StorageKeys.routines, routines);
}

/** Daily completion resets when `lastCompletedOn` is not today. */
function withDailyReset(routine: Routine): Routine {
  if (routine.lastCompletedOn === todayISO()) return routine;
  return { ...routine, completedStepIds: [], skippedStepIds: [], skippedOn: undefined };
}

function toSteps(drafts: DraftStep[]): RoutineStep[] {
  return drafts
    .filter((s) => s.title.trim())
    .map((s) => ({
      id: createId('step'),
      title: s.title.trim(),
      timeBlock: s.timeBlock,
      durationMinutes: s.durationMinutes,
    }));
}

export const useRoutinesStore = create<RoutinesState>((set, get) => ({
  routines: [],
  loaded: false,

  async load() {
    const cached = await cache.get<Routine[]>(StorageKeys.routines);
    if (cached) set({ routines: cached.map(withDailyReset), loaded: true });

    const uid = userId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    try {
      const remote = await routinesService.list(uid);
      const { pending } = splitPending(remote, get().routines);
      void pending; // sync engine drains queued creates
      const merged = mergeByUpdatedAt(get().routines, remote).map(withDailyReset);
      set({ routines: merged, loaded: true });
      persist(merged);
    } catch {
      set({ loaded: true });
    }
  },

  async add(input) {
    const uid = userId();
    const now = new Date().toISOString();
    const routine: Routine = {
      id: createId('routine'),
      userId: uid ?? 'local',
      name: input.name.trim(),
      type: input.type,
      days: input.days ?? [],
      steps: toSteps(input.steps),
      completedStepIds: [],
      skippedStepIds: [],
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    const next = [...get().routines, routine];
    set({ routines: next });
    persist(next);

    if (uid && isSupabaseConfigured) {
      try {
        const saved = await routinesService.create(routine);
        set({ routines: get().routines.map((r) => (r.id === routine.id ? saved : r)) });
        persist(get().routines);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'routines',
          kind: 'create',
          recordId: routine.id,
          userId: uid,
          payload: routine as unknown as Record<string, unknown>,
        });
      }
    }
  },

  async update(id, patch) {
    const next = get().routines.map((r) =>
      r.id === id ? { ...r, ...patch, updatedAt: new Date().toISOString() } : r,
    );
    set({ routines: next });
    persist(next);
    const uid = userId();
    if (isSupabaseConfigured && uid) {
      try {
        await routinesService.update(id, patch);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'routines',
          kind: 'update',
          recordId: id,
          userId: uid,
          payload: patch as unknown as Record<string, unknown>,
        });
      }
    }
  },

  async saveSteps(id, steps) {
    // Prune completion ids that no longer exist after an edit.
    const routine = get().routines.find((r) => r.id === id);
    const valid = new Set(steps.map((s) => s.id));
    const completedStepIds = (routine?.completedStepIds ?? []).filter((sid) => valid.has(sid));
    await get().update(id, { steps, completedStepIds });
  },

  async reorderSteps(id, orderedStepIds) {
    const routine = get().routines.find((r) => r.id === id);
    if (!routine) return;
    const byId = new Map(routine.steps.map((s) => [s.id, s]));
    const steps = orderedStepIds.map((sid) => byId.get(sid)).filter(Boolean) as RoutineStep[];
    // Keep any steps not present in the order list (safety) appended.
    for (const s of routine.steps) if (!orderedStepIds.includes(s.id)) steps.push(s);
    await get().update(id, { steps });
  },

  async toggleStep(routineId, stepId) {
    const routine = get().routines.find((r) => r.id === routineId);
    if (!routine) return;
    const has = routine.completedStepIds.includes(stepId);
    const completedStepIds = has
      ? routine.completedStepIds.filter((sid) => sid !== stepId)
      : [...routine.completedStepIds, stepId];
    // Completing a step clears any skip on it — completed and skipped are
    // mutually exclusive.
    const skippedStepIds = (routine.skippedStepIds ?? []).filter((sid) => sid !== stepId);
    await get().update(routineId, {
      completedStepIds,
      skippedStepIds,
      lastCompletedOn: todayISO(),
    });
  },

  async skipStep(routineId, stepId) {
    const routine = get().routines.find((r) => r.id === routineId);
    if (!routine) return;
    const skipped = routine.skippedStepIds ?? [];
    const has = skipped.includes(stepId);
    const skippedStepIds = has ? skipped.filter((sid) => sid !== stepId) : [...skipped, stepId];
    // Skipping a step clears any completion on it (mutually exclusive).
    const completedStepIds = has
      ? routine.completedStepIds
      : routine.completedStepIds.filter((sid) => sid !== stepId);
    await get().update(routineId, {
      completedStepIds,
      skippedStepIds,
      lastCompletedOn: todayISO(),
    });
  },

  async resetCompletion(id) {
    await get().update(id, {
      completedStepIds: [],
      skippedStepIds: [],
      lastCompletedOn: todayISO(),
      skippedOn: undefined,
    });
  },

  async skipToday(id) {
    const routine = get().routines.find((r) => r.id === id);
    if (!routine) return;
    const allStepIds = routine.steps.map((s) => s.id);
    await get().update(id, {
      completedStepIds: allStepIds,
      lastCompletedOn: todayISO(),
      skippedOn: todayISO(),
    });
  },

  async remove(id) {
    const next = get().routines.filter((r) => r.id !== id);
    set({ routines: next });
    persist(next);
    const uid = userId();
    if (isSupabaseConfigured && uid) {
      try {
        await routinesService.remove(id);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'routines',
          kind: 'delete',
          recordId: id,
          userId: uid,
          payload: {},
        });
      }
    }
  },

  async restore(routine) {
    const next = [...get().routines.filter((r) => r.id !== routine.id), routine];
    set({ routines: next });
    persist(next);
    const uid = userId();
    if (isSupabaseConfigured && uid) {
      try {
        await routinesService.create(routine);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'routines',
          kind: 'restore',
          recordId: routine.id,
          userId: uid,
          payload: routine as unknown as Record<string, unknown>,
        });
      }
    }
  },
}));

// ── Selectors ────────────────────────────────────────────────────────────────
// Day-aware: applies `withDailyReset` at read time so the Routines tab drops
// yesterday's ticked steps and skips the moment the day rolls over, rather than
// waiting for the next `load()` or step toggle. Keyed on the day so the reset
// re-runs at midnight even though `s.routines` hasn't changed.
export const selectActiveRoutines = memoSelectorByDay(
  (s: RoutinesState) => s.routines,
  (s: RoutinesState) => s.routines.filter((r) => r.active).map(withDailyReset),
);

export const selectRoutineById = (id: string) => (s: RoutinesState) =>
  s.routines.find((r) => r.id === id) ?? null;

/** Returns true if the routine's day schedule includes today (empty = all days). */
export function routineAppliesToday(routine: Routine, date: Date = new Date()): boolean {
  return routine.days.length === 0 || routine.days.includes(date.getDay());
}

/**
 * The active routine matching the current context (morning/workday/…) and
 * today's day schedule.
 *
 * Applies `withDailyReset` at **read** time. `load()` also resets, but that only
 * runs at startup — so an app left open across midnight kept yesterday's ticked
 * steps and treated the routine as already finished for the new day. Resetting
 * here means the rollover is reflected the moment anything re-reads, and
 * `useTodayStore` re-renders consumers at the boundary so that happens promptly.
 *
 * Read-only: this derives a fresh object for display and never writes. The
 * stored record is normalised by the next `load()` or step toggle.
 */
let activeRoutineCache: {
  source: Routine[];
  day: string;
  type: string;
  result: Routine | null;
} | null = null;

export const selectActiveRoutineNow = (s: RoutinesState): Routine | null => {
  const type = activeRoutineType();
  const day = todayISO();
  // `withDailyReset` returns a *new* object whenever a reset applies, so this
  // must be memoised: an unstable reference would re-render every consumer on
  // every read and trip Zustand's "Maximum update depth exceeded".
  if (
    activeRoutineCache &&
    activeRoutineCache.source === s.routines &&
    activeRoutineCache.day === day &&
    activeRoutineCache.type === type
  ) {
    return activeRoutineCache.result;
  }

  const today = new Date();
  const matches = s.routines
    .filter(
      (r) => r.active && r.type === type && r.steps.length > 0 && routineAppliesToday(r, today),
    )
    .map(withDailyReset);
  // Prefer one still in progress today (has an unhandled step), else the first.
  const result =
    matches.length === 0 ? null : (matches.find((r) => nextStep(r) !== null) ?? matches[0]!);

  activeRoutineCache = { source: s.routines, day, type, result };
  return result;
};

/** A step is "handled" if it's completed OR skipped. */
export function isStepHandled(routine: Routine, stepId: string): boolean {
  return (
    routine.completedStepIds.includes(stepId) || (routine.skippedStepIds ?? []).includes(stepId)
  );
}

export function routineProgress(routine: Routine): number {
  if (routine.steps.length === 0) return 0;
  // Skipped steps count as handled so the routine can still reach 100% / "done".
  const handled = routine.steps.filter((s) => isStepHandled(routine, s.id)).length;
  return handled / routine.steps.length;
}

/** Next not-yet-handled step (for execution + dashboard). Skipped steps are
 *  handled, so the player advances past them. */
export function nextStep(routine: Routine): RoutineStep | null {
  return routine.steps.find((s) => !isStepHandled(routine, s.id)) ?? null;
}
