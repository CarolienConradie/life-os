import { create } from 'zustand';

import { routinesService } from '@/services/routinesService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import {
  hydrateSyncLedger,
  noteDeletedLocally,
  noteDeletedRemotely,
  noteRestored,
  noteSynced,
  reconcileDeletions,
} from '@/services/syncLedger';
import { enqueueMissingCreates, useSyncQueue } from '@/services/syncQueue';
import type { Routine, RoutineStep, RoutineType } from '@/types';
import {
  clearStartFor,
  clearStepLogFor,
  clearSwapFor,
  createId,
  fireCompletionFeedback,
  localDayOf,
  logStart,
  logStepEvent,
  logStepEvents,
  logSwap,
  mergeByUpdatedAt,
  rekeyLegacyIds,
  routinePlannedTime,
  routineStartedTimeOn,
  splitPending,
  standsInFor,
  todayISO,
  unlogStepEvent,
  wasReplacedOn,
} from '@/utils';

import { currentUserId } from './currentUser';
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
  /** Run `substituteId` in `id`'s place today: the original stands down as
   *  replaced (not skipped), and the substitute takes over its slot in the plan. */
  swapToday: (id: string, substituteId: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Drop a routine the server has already deleted (a realtime DELETE). Local only. */
  forget: (id: string) => void;
  /** Reinserts a previously-removed routine (used by the undo toast). */
  restore: (routine: Routine) => Promise<void>;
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
  // A replaced day is excluded for the same reason a skipped one is. `swapToday`
  // marks every step handled so the routine stops asking, and without this that
  // bookkeeping would be read back as "the routine was completed" — logging a
  // completion for a routine that demonstrably did not run.
  const handled =
    isRoutineHandled(routine) && routine.skippedOn !== today && !wasReplacedOn(routine, today);
  const next = new Set(routine.completedDates ?? []);
  if (handled) next.add(today);
  else next.delete(today);
  const current = routine.completedDates ?? [];
  if (next.size === current.length && current.every((d) => next.has(d))) return undefined;
  return [...next];
}

/** The routine this one is standing in for on `date`, if any. Carried onto every
 *  start it records, so correcting a stand-in's start time doesn't quietly drop
 *  the fact that it was a stand-in. */
function standingInForId(routines: Routine[], routine: Routine, date: string): string | undefined {
  return standsInFor(routines, routine, date)[0]?.id;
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

    const uid = currentUserId();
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
    const uid = currentUserId();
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
    // One timestamp for the edit, used locally, sent to the server and
    // queued with the op — so a write that waits days in the outbox still
    // claims the moment it was made. See services/conditionalUpdate.ts.
    const edit = { ...patch, updatedAt: new Date().toISOString() };
    const next = get().routines.map((r) => (r.id === id ? { ...r, ...edit } : r));
    set({ routines: next });
    persist(next);
    const uid = currentUserId();
    if (isSupabaseConfigured && uid) {
      try {
        await routinesService.update(id, edit);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'routines',
          kind: 'update',
          recordId: id,
          userId: uid,
          payload: edit as unknown as Record<string, unknown>,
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
    // Auto-stamp the start time on the first action of the day, unless already
    // set — and record it durably, since `startedAt` itself does not survive
    // the night.
    if (!has && !startedToday(routine)) {
      const at = new Date().toISOString();
      patch.startedAt = at;
      patch.startLog = logStart(routine.startLog, {
        date: todayISO(),
        at,
        plannedTime: routinePlannedTime(routine),
        insteadOfRoutineId: standingInForId(get().routines, routine, todayISO()),
      });
    }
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
    const routine = get().routines.find((r) => r.id === id);
    const today = todayISO();
    // Stamp lastCompletedOn so withDailyReset keeps today's start through a
    // re-read even if no step is completed yet.
    const patch: Partial<Routine> = { startedAt, lastCompletedOn: today };
    if (routine) {
      // `startedAt` is wiped at midnight, so the durable log is written in the
      // same breath or the day's start is gone by morning. Clearing the time
      // clears the day's entry rather than recording a start with no time.
      patch.startLog = startedAt
        ? logStart(routine.startLog, {
            date: today,
            at: startedAt,
            plannedTime: routinePlannedTime(routine),
            insteadOfRoutineId: standingInForId(get().routines, routine, today),
          })
        : clearStartFor(routine.startLog, today);
    }
    await get().update(id, patch);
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
      // Same for the start and any substitution: a blank day did not begin, and
      // nothing stood in for it.
      startLog: clearStartFor(routine?.startLog, today),
      swapLog: clearSwapFor(routine?.swapLog, today),
      startedAt: undefined,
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

  /**
   * Run one routine in another's place for today.
   *
   * Picking an alternative used to open the substitute's player and change
   * nothing else: the original sat in the day's plan as though it were still
   * waiting, the substitute never appeared in the plan at all, and by the next
   * morning there was no record that either thing had happened. A swap is a
   * decision about the day, so it is written down as one.
   *
   * Two writes, one event. The original stands down as *replaced* — not
   * skipped: the slot was used, and filing it as a skip would lose the only
   * record of what used it. The substitute takes over that slot: it is stamped
   * as started now, and its start carries the original's planned time, so the
   * day shows both what the plan asked for and where the morning actually
   * landed.
   */
  async swapToday(id, substituteId) {
    const routine = get().routines.find((r) => r.id === id);
    const substitute = get().routines.find((r) => r.id === substituteId);
    if (!routine || !substitute || routine.id === substitute.id) return;
    const today = todayISO();
    const now = new Date().toISOString();

    const replaced: Partial<Routine> = {
      // Every step marked handled so the routine stops asking for itself, the
      // same bookkeeping `skipToday` does. `nextCompletedDates` knows a replaced
      // day is not a completed one, so this cannot be read back as a finish.
      completedStepIds: routine.steps.map((s) => s.id),
      lastCompletedOn: today,
      swapLog: logSwap(routine.swapLog, substitute.id, today, now),
      // The original was not begun and its steps were not individually decided.
      stepLog: clearStepLogFor(routine.stepLog, today),
      startLog: clearStartFor(routine.startLog, today),
      startedAt: undefined,
    };
    const completedDates = nextCompletedDates({ ...routine, ...replaced }, today);
    if (completedDates !== undefined) replaced.completedDates = completedDates;
    await get().update(routine.id, replaced);

    await get().update(substitute.id, {
      startedAt: now,
      lastCompletedOn: today,
      startLog: logStart(substitute.startLog, {
        date: today,
        at: now,
        // The slot it inherited, not its own — a 10-minute reset run in place of
        // the 07:00 morning is measured against 07:00, because that is the time
        // the day actually asked for.
        plannedTime: routinePlannedTime(routine) ?? routinePlannedTime(substitute),
        insteadOfRoutineId: routine.id,
      }),
    });
  },

  forget(id) {
    noteDeletedRemotely('routines', id);
    if (!get().routines.some((r) => r.id === id)) return;
    const next = get().routines.filter((r) => r.id !== id);
    set({ routines: next });
    persist(next);
  },

  async remove(id) {
    const next = get().routines.filter((r) => r.id !== id);
    set({ routines: next });
    persist(next);
    // Tombstone first: until the server stops returning this row, a load would
    // otherwise merge it straight back in.
    noteDeletedLocally('routines', id);
    const uid = currentUserId();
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
    const uid = currentUserId();
    if (isSupabaseConfigured && uid) {
      const queueRestore = () =>
        useSyncQueue.getState().enqueue({
          entity: 'routines',
          kind: 'restore',
          recordId: routine.id,
          userId: uid,
          payload: routine as unknown as Record<string, unknown>,
        });
      // A delete that is still queued would otherwise run after this and
      // remove the routine again; one already on the wire must land first.
      if (useSyncQueue.getState().withdrawDelete('routines', routine.id) === 'sending') {
        queueRestore();
        return;
      }
      try {
        await routinesService.create(routine);
      } catch {
        queueRestore();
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

/** True when the routine's `startedAt` is set and falls on today. */
export function startedToday(routine: Routine): boolean {
  return !!routine.startedAt && localDayOf(routine.startedAt) === todayISO();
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
