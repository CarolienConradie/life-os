import { create } from 'zustand';

import { activeRoutineType } from '@/constants/routines';
import { routinesService } from '@/services/routinesService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import {
  hydrateSyncLedger,
  noteDeletedLocally,
  noteRestored,
  noteSynced,
  reconcileDeletions,
} from '@/services/syncLedger';
import { enqueueMissingCreates, useSyncQueue } from '@/services/syncQueue';
import type { Routine, RoutineStep, RoutineType } from '@/types';
import {
  clearStepLogFor,
  createId,
  fireCompletionFeedback,
  logStepEvent,
  logStepEvents,
  mergeByUpdatedAt,
  rekeyLegacyIds,
  routineStartedTimeOn,
  splitPending,
  todayISO,
  unlogStepEvent,
} from '@/utils';

import { useAuthStore } from './authStore';
import { memoSelectorByDay } from './selectorCache';

export interface DraftStep {
  title: string;
  timeBlock?: string;
  durationMinutes?: number;
  essential?: boolean;
}

export interface NewRoutineInput {
  name: string;
  type: RoutineType;
  days?: number[];
  steps: DraftStep[];
  backupRoutineId?: string;
  durationMinutes?: number;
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
  /** Set (or clear) today's start time. Pass an ISO timestamp, or undefined to
   *  clear. "Started at 6am", correctable to 7 when life happens. */
  setStartTime: (id: string, startedAt: string | undefined) => Promise<void>;
  /** Rough-day "essentials only": skip every non-essential step, or restore them
   *  when already in essentials-only mode. No-op if no steps are marked essential. */
  toggleEssentialsOnly: (id: string) => Promise<void>;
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
  return {
    ...routine,
    completedStepIds: [],
    skippedStepIds: [],
    skippedOn: undefined,
    startedAt: undefined,
  };
}

/** Whether every step is handled (completed or skipped) — the app's definition
 *  of a routine being "done" for the day. */
function isRoutineHandled(routine: Routine): boolean {
  if (routine.steps.length === 0) return false;
  return routine.steps.every(
    (s) => routine.completedStepIds.includes(s.id) || (routine.skippedStepIds ?? []).includes(s.id),
  );
}

/** The `completedDates` log a routine *should* hold today, or undefined when it
 *  already matches — so callers only write when the log changes. A day the
 *  routine was explicitly skipped (`skippedOn`) is never logged as completed. */
function nextCompletedDates(routine: Routine, today: string): string[] | undefined {
  const handled = isRoutineHandled(routine) && routine.skippedOn !== today;
  const next = new Set(routine.completedDates ?? []);
  if (handled) next.add(today);
  else next.delete(today);
  const current = routine.completedDates ?? [];
  if (next.size === current.length && current.every((d) => next.has(d))) return undefined;
  return [...next];
}

function toSteps(drafts: DraftStep[]): RoutineStep[] {
  return drafts
    .filter((s) => s.title.trim())
    .map((s) => ({
      id: createId('step'),
      title: s.title.trim(),
      timeBlock: s.timeBlock,
      durationMinutes: s.durationMinutes,
      essential: s.essential,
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
    await hydrateSyncLedger();
    try {
      // Settle deletions first, so a routine deleted on another device isn't
      // read as one the server never received — and re-uploaded.
      const { remote, local } = reconcileDeletions(
        'routines',
        await routinesService.list(uid),
        get().routines,
      );
      // Pre-UUID-migration ids get real ones first, or they can never be
      // inserted and the queue fails on them forever. `backupRoutineId` points
      // at another routine, so it has to follow the same remapping or it dangles.
      const { records: rekeyed, idMap } = rekeyLegacyIds(mergeByUpdatedAt(local, remote));
      const merged = rekeyed
        .map((r) =>
          r.backupRoutineId && idMap.has(r.backupRoutineId)
            ? { ...r, backupRoutineId: idMap.get(r.backupRoutineId) }
            : r,
        )
        .map(withDailyReset);
      const { pending } = splitPending(remote, merged);
      // Routines the server has never seen get (re-)queued so they stop being
      // stranded on this device — see `enqueueMissingCreates`.
      enqueueMissingCreates('routines', pending, uid);
      set({ routines: merged, loaded: true });
      persist(merged);
      noteSynced(
        'routines',
        remote.map((r) => r.id),
      );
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
      backupRoutineId: input.backupRoutineId,
      durationMinutes: input.durationMinutes,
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
    const patch: Partial<Routine> = {
      completedStepIds,
      skippedStepIds,
      lastCompletedOn: todayISO(),
      // Un-ticking clears the entry rather than recording a skip: a cleared
      // step is an absence, and writing it down as a decision would blur the
      // one distinction the skip design exists to keep.
      stepLog: has
        ? unlogStepEvent(routine.stepLog, stepId)
        : logStepEvent(routine.stepLog, { stepId, status: 'completed' }),
    };
    // Auto-stamp the start time on the first action of the day, unless already set.
    if (!has && !startedToday(routine)) patch.startedAt = new Date().toISOString();
    const completedDates = nextCompletedDates({ ...routine, ...patch }, todayISO());
    if (completedDates !== undefined) patch.completedDates = completedDates;
    await get().update(routineId, patch);
    // Un-ticking is a correction, not a win. Finishing the last step gets the
    // bigger celebration.
    if (!has) {
      const done = completedStepIds.length >= routine.steps.length;
      void fireCompletionFeedback(done ? 'routineFinished' : 'routineStepDone');
    }
  },

  async setStartTime(id, startedAt) {
    // Stamp lastCompletedOn so withDailyReset keeps today's start through a
    // re-read even if no step is completed yet.
    await get().update(id, { startedAt, lastCompletedOn: todayISO() });
  },

  async toggleEssentialsOnly(id) {
    const routine = get().routines.find((r) => r.id === id);
    if (!routine) return;
    const nonEssential = routine.steps.filter((s) => !s.essential);
    if (nonEssential.length === 0 || nonEssential.length === routine.steps.length) return;
    const skipped = new Set(routine.skippedStepIds ?? []);
    // In lite mode already when every non-essential step is skipped → restore.
    const inLite = nonEssential.every((s) => skipped.has(s.id));
    let skippedStepIds: string[];
    if (inLite) {
      const nonEssentialIds = new Set(nonEssential.map((s) => s.id));
      skippedStepIds = (routine.skippedStepIds ?? []).filter((sid) => !nonEssentialIds.has(sid));
    } else {
      for (const s of nonEssential) skipped.add(s.id);
      skippedStepIds = [...skipped];
    }
    // Skipping and completing are mutually exclusive.
    const completedStepIds = routine.completedStepIds.filter(
      (sid) => !skippedStepIds.includes(sid),
    );
    const patch: Partial<Routine> = {
      skippedStepIds,
      completedStepIds,
      lastCompletedOn: todayISO(),
      // Entering lite mode is a batch of real skip decisions; leaving it
      // withdraws them.
      stepLog: inLite
        ? nonEssential.reduce((log, st) => unlogStepEvent(log, st.id), routine.stepLog ?? [])
        : logStepEvents(
            routine.stepLog,
            nonEssential.map((st) => ({ stepId: st.id, status: 'skipped' as const })),
          ),
    };
    const completedDates = nextCompletedDates({ ...routine, ...patch }, todayISO());
    if (completedDates !== undefined) patch.completedDates = completedDates;
    await get().update(id, patch);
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
    const patch: Partial<Routine> = {
      completedStepIds,
      skippedStepIds,
      lastCompletedOn: todayISO(),
      stepLog: has
        ? unlogStepEvent(routine.stepLog, stepId)
        : logStepEvent(routine.stepLog, { stepId, status: 'skipped' }),
    };
    const completedDates = nextCompletedDates({ ...routine, ...patch }, todayISO());
    if (completedDates !== undefined) patch.completedDates = completedDates;
    await get().update(routineId, patch);
    // Only the skip is acknowledged; un-skipping is a correction.
    if (!has) void fireCompletionFeedback('skipped');
  },

  async resetCompletion(id) {
    const routine = get().routines.find((r) => r.id === id);
    const today = todayISO();
    // Undoing today's skip also removes it from the skip history.
    const skippedDates = (routine?.skippedDates ?? []).filter((d) => d !== today);
    const patch: Partial<Routine> = {
      completedStepIds: [],
      skippedStepIds: [],
      lastCompletedOn: today,
      skippedOn: undefined,
      skippedDates,
      // Resetting the day withdraws today's step decisions too — the history
      // should say the day is blank, not that every step was undone.
      stepLog: clearStepLogFor(routine?.stepLog, today),
    };
    if (routine) {
      const completedDates = nextCompletedDates({ ...routine, ...patch }, today);
      if (completedDates !== undefined) patch.completedDates = completedDates;
    }
    await get().update(id, patch);
  },

  async skipToday(id) {
    const routine = get().routines.find((r) => r.id === id);
    if (!routine) return;
    const allStepIds = routine.steps.map((s) => s.id);
    const today = todayISO();
    // Log the skip so History can show it after `skippedOn` resets tomorrow.
    const skippedDates = (routine.skippedDates ?? []).includes(today)
      ? routine.skippedDates
      : [...(routine.skippedDates ?? []), today];
    const patch: Partial<Routine> = {
      completedStepIds: allStepIds,
      lastCompletedOn: today,
      skippedOn: today,
      skippedDates,
      // Skipping the whole routine is one decision about the routine, not a
      // decision about each step. `skippedDates` records it; the step log stays
      // empty for the day so "where does this routine stop" isn't polluted by
      // days it never started.
      stepLog: clearStepLogFor(routine.stepLog, today),
    };
    // A skipped day is never logged as completed.
    const completedDates = nextCompletedDates({ ...routine, ...patch }, today);
    if (completedDates !== undefined) patch.completedDates = completedDates;
    await get().update(id, patch);
    void fireCompletionFeedback('skipped');
  },

  async remove(id) {
    const next = get().routines.filter((r) => r.id !== id);
    set({ routines: next });
    persist(next);
    // Tombstone first: until the server stops returning this row, a load would
    // otherwise merge it straight back in.
    noteDeletedLocally('routines', id);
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
    // Undo of a delete — lift the tombstone or the next load would re-remove it.
    noteRestored('routines', routine.id);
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

/** True when the routine's `startedAt` is set and falls on today. */
export function startedToday(routine: Routine): boolean {
  return !!routine.startedAt && routine.startedAt.slice(0, 10) === todayISO();
}

/** Today's start time as 'HH:mm', or undefined if not started today. The same
 *  reading the agenda and timeline place the routine by — one source, so the
 *  player's "started 07:12" and its slot on the schedule can't disagree. */
export function startedTimeToday(routine: Routine): string | undefined {
  return routineStartedTimeOn(routine, todayISO());
}

/** Estimated routine length: the user-set whole-routine duration, else the sum
 *  of step durations. 0 when neither is available. */
export function routineTotalMinutes(routine: Routine): number {
  if (routine.durationMinutes && routine.durationMinutes > 0) return routine.durationMinutes;
  return routine.steps.reduce((sum, s) => sum + (s.durationMinutes ?? 0), 0);
}

/** True when at least one (but not every) step is marked essential — the
 *  condition under which "essentials only" mode is meaningful. */
export function hasEssentialSubset(routine: Routine): boolean {
  const essential = routine.steps.filter((s) => s.essential).length;
  return essential > 0 && essential < routine.steps.length;
}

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
