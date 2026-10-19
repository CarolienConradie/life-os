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
import type { ISODateString, Routine, RoutineSkipNote, RoutineStep, RoutineType } from '@/types';
import {
  clearStartFor,
  clearStepLogFor,
  clearSwapFor,
  createId,
  fireCompletionFeedback,
  isRoutineSkippedOn,
  isRunPaused,
  localDayOf,
  logStart,
  logStepEvent,
  logStepEvents,
  logSwap,
  mergeByUpdatedAt,
  NEW_DAY,
  rekeyLegacyIds,
  requiredStepsFor,
  routineDayState,
  routineLengthMinutes,
  routinePlannedTime,
  routineStartedTimeOn,
  skipNoteOn,
  splitPending,
  stackAmount,
  stackedBy,
  standsInFor,
  startOn,
  STEP_NOTE_MAX,
  stepEventsOn,
  stoppedAtOn,
  swapOn,
  todayISO,
  unlogStepEvent,
  wasReplacedOn,
  withDailyReset,
  withSkipNote,
} from '@/utils';

import { commitWrite } from './commitWrite';
import { currentUserId } from './currentUser';
import { useHabitsStore } from './habitsStore';
import { memoSelectorByDay } from './selectorCache';

export interface DraftStep {
  title: string;
  timeBlock?: string;
  durationMinutes?: number;
  essential?: boolean;
  habit?: RoutineStep['habit'];
  note?: string;
  url?: string;
  optional?: boolean;
  days?: number[];
  emoji?: string;
}

export interface NewRoutineInput {
  name: string;
  type: RoutineType;
  days?: number[];
  steps: DraftStep[];
  backupRoutineId?: string;
  durationMinutes?: number;
  startTime?: string;
  doneBy?: string;
  onDemand?: boolean;
  reminder?: Routine['reminder'];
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
  /** Put back a day taken by `daySnapshot` — the undo for Start over. */
  restoreDay: (id: string, snapshot: RoutineDaySnapshot) => Promise<void>;
  skipToday: (id: string) => Promise<void>;
  /** Withdraw today's skip; the steps already decided stay as they were. */
  unskipToday: (id: string) => Promise<void>;
  /** Say why it was skipped on `date` (0064) — a reason from the closed list
   *  and/or a note. Neither clears it. Only for a day it was skipped. */
  setSkipReason: (
    id: string,
    date: ISODateString,
    why: { reason?: RoutineSkipNote['reason']; note?: string },
  ) => Promise<void>;
  /** Run `substituteId` in `id`'s place today: the original stands down as
   *  replaced (not skipped), and the substitute takes over its slot in the plan. */
  swapToday: (id: string, substituteId: string) => Promise<void>;
  /** Withdraw today's swap: the original is back, and the substitute no longer
   *  stands in for it. */
  unswapToday: (id: string) => Promise<void>;
  /** End a run early on purpose. The steps left stay undecided. */
  stopToday: (id: string) => Promise<void>;
  /** Pick a stopped run back up. */
  unstopToday: (id: string) => Promise<void>;
  /** Pause today's run clock; `resumeRun` restarts it. */
  pauseRun: (id: string) => Promise<void>;
  resumeRun: (id: string) => Promise<void>;
  /** Give a step more time (+1 / +5) for today's run. */
  extendStep: (id: string, stepId: string, minutes: number) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Drop a routine the server has already deleted (a realtime DELETE). Local only. */
  forget: (id: string) => void;
  /** Reinserts a previously-removed routine (used by the undo toast). */
  restore: (routine: Routine) => Promise<void>;
}

function persist(routines: Routine[]) {
  void cache.set(StorageKeys.routines, routines);
}

/**
 * A routine as today sees it. Every mutation reads through this rather than the
 * stored record: the stored one still holds yesterday's ticks until something
 * writes a new day over them, and deciding "tick or un-tick?" from yesterday's
 * list made the first tap of a morning adopt the rest of yesterday as today's —
 * whenever the app had stayed open past midnight.
 */
function current(routines: Routine[], id: string): Routine | undefined {
  const found = routines.find((r) => r.id === id);
  return found && withDailyReset(found);
}

/** Skipped or swapped out today: a decision about the whole routine, which its
 *  steps wait on rather than quietly override. Undo it to tick steps again. */
function settledAsWhole(routine: Routine): boolean {
  const today = todayISO();
  return isRoutineSkippedOn(routine, today) || wasReplacedOn(routine, today);
}

/** Today's part of a routine, kept so Start over can be undone. */
export type RoutineDaySnapshot = Pick<
  Routine,
  | 'completedStepIds'
  | 'skippedStepIds'
  | 'skippedOn'
  | 'skippedDates'
  | 'completedDates'
  | 'stepLog'
  | 'startLog'
  | 'swapLog'
  | 'startedAt'
>;

export function daySnapshot(routine: Routine): RoutineDaySnapshot {
  const r = withDailyReset(routine);
  return {
    completedStepIds: r.completedStepIds,
    skippedStepIds: r.skippedStepIds,
    skippedOn: r.skippedOn,
    skippedDates: r.skippedDates,
    completedDates: r.completedDates,
    stepLog: r.stepLog,
    startLog: r.startLog,
    swapLog: r.swapLog,
    startedAt: r.startedAt,
  };
}

/**
 * Today's step lists as the day's step log records them. Undoing a skip or a
 * swap rebuilds them from here: a skip or swap made before this version wrote
 * every step into `completedStepIds` as bookkeeping and cleared the log, and
 * taking it back would otherwise have read as a finished routine — and logged
 * one. For anything recorded since, the log and the lists already agree.
 */
function stepsFromLog(
  routine: Routine,
  date: ISODateString,
): Pick<Routine, 'completedStepIds' | 'skippedStepIds'> {
  const current = new Set(routine.steps.map((s) => s.id));
  const events = stepEventsOn(routine.stepLog, date).filter((e) => current.has(e.stepId));
  return {
    completedStepIds: events.filter((e) => e.status === 'completed').map((e) => e.stepId),
    skippedStepIds: events.filter((e) => e.status === 'skipped').map((e) => e.stepId),
  };
}

/** Today's start log with an open pause closed at `at`. A tick or a skip is
 *  someone carrying on, so the clock runs again. */
function withPauseClosed(
  log: Routine['startLog'],
  date: ISODateString,
  at: string,
): Routine['startLog'] {
  const start = startOn(log, date);
  if (!start || !isRunPaused(start)) return log;
  const pauses = start.pauses!.map((p, i, all) => (i === all.length - 1 ? { ...p, to: at } : p));
  return logStart(log, { ...start, pauses });
}

/** Today's start entry without its stop: ticking a step on a stopped run picks
 *  it back up. */
function withoutStop(routine: Routine, date: ISODateString): Routine['startLog'] {
  const start = startOn(routine.startLog, date);
  if (!start?.stoppedAt) return routine.startLog;
  return logStart(routine.startLog, { ...start, stoppedAt: undefined });
}

/**
 * Keep the habits a routine's steps count toward in step with today's ticks
 * (habit stacking): a linked step completed today has its habit logged, and
 * one no longer completed has the log it made taken back. Run after every
 * change to the day's steps — a tick, an un-tick, a skip over a done step,
 * Start over and its undo — so the habit can never disagree with the routine.
 * A step that was only skipped logs nothing on the habit.
 */
async function syncStackedHabits(routineId: string): Promise<void> {
  const routine = current(useRoutinesStore.getState().routines, routineId);
  if (!routine) return;
  const habitsStore = useHabitsStore.getState();
  const today = todayISO();
  for (const step of routine.steps) {
    if (!step.habit) continue;
    const habit = useHabitsStore.getState().habits.find((h) => h.id === step.habit!.id);
    if (!habit) continue;
    const via = { routineId: routine.id, stepId: step.id };
    const done = routine.completedStepIds.includes(step.id);
    const logged = stackedBy(habit, today, via);
    if (done && !logged) await habitsStore.logFromStep(habit.id, via, stackAmount(habit, step));
    else if (!done && logged) await habitsStore.unlogFromStep(habit.id, via);
  }
}

/** Whether every step is handled (completed or skipped) — the app's definition
 *  of a routine being "done" for the day. */
function isRoutineHandled(routine: Routine): boolean {
  // Today's steps the run asks for: one on other days, or optional, isn't.
  const required = requiredStepsFor(routine);
  if (required.length === 0) return false;
  return required.every(
    (s) => routine.completedStepIds.includes(s.id) || (routine.skippedStepIds ?? []).includes(s.id),
  );
}

/** The `completedDates` log a routine *should* hold today, or undefined when it
 *  already matches — so callers only write when the log changes. A day the
 *  routine was explicitly skipped (`skippedOn`) is never logged as completed. */
function nextCompletedDates(routine: Routine, today: string): string[] | undefined {
  // A replaced day is excluded for the same reason a skipped one is: whatever
  // of the original was done before the swap, it is the substitute that ran in
  // the slot, and logging a completion for the original would claim a routine
  // that did not run.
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
      ...(s.habit && { habit: s.habit }),
      ...stepExtras(s),
    }));
}

/** The optional details a step may carry, only where set: a note, a link,
 *  optional, its own days, an emoji. */
export function stepExtras(
  s: Pick<RoutineStep, 'note' | 'url' | 'optional' | 'days' | 'emoji'>,
): Partial<RoutineStep> {
  return {
    ...(s.note?.trim() && { note: s.note.trim().slice(0, STEP_NOTE_MAX) }),
    ...(s.url?.trim() && { url: s.url.trim() }),
    ...(s.optional && { optional: true }),
    ...(s.days?.length && { days: [...s.days].sort((a, b) => a - b) }),
    ...(s.emoji?.trim() && { emoji: s.emoji.trim() }),
  };
}

export const useRoutinesStore = create<RoutinesState>((set, get) => ({
  routines: [],
  loaded: false,

  async load() {
    const cached = await cache.get<Routine[]>(StorageKeys.routines);
    if (cached) set({ routines: cached.map((r) => withDailyReset(r)), loaded: true });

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
        .map((r) => withDailyReset(r));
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
      ...(input.startTime && { startTime: input.startTime }),
      ...(input.doneBy && { doneBy: input.doneBy }),
      ...(input.onDemand && { onDemand: true }),
      ...(input.reminder && { reminder: input.reminder }),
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
    // A write that opens a new day carries the cleared live state with it.
    // Otherwise stamping today's `lastCompletedOn` over a row still holding
    // yesterday's ticks makes them today's — here, and on every device that
    // loads the row. Fields the patch sets itself win over the cleared ones.
    const stored = get().routines.find((r) => r.id === id);
    const today = todayISO();
    const opensDay =
      !!stored && patch.lastCompletedOn === today && stored.lastCompletedOn !== today;
    // One timestamp for the edit, used locally, sent to the server and
    // queued with the op — so a write that waits days in the outbox still
    // claims the moment it was made. See services/conditionalUpdate.ts.
    const edit = {
      ...(opensDay ? NEW_DAY : {}),
      ...patch,
      updatedAt: new Date().toISOString(),
    };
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
    const routine = current(get().routines, id);
    // Prune decisions about steps that no longer exist after an edit — skips
    // too, or Up next counted a deleted step's skip ("7/6 steps").
    const valid = new Set(steps.map((s) => s.id));
    const patch: Partial<Routine> = {
      steps,
      completedStepIds: (routine?.completedStepIds ?? []).filter((sid) => valid.has(sid)),
      skippedStepIds: (routine?.skippedStepIds ?? []).filter((sid) => valid.has(sid)),
    };
    // An edit can finish the day or unfinish it: delete the last open step
    // mid-run and the routine is done; add one to a finished routine and it is
    // not. History reads `completedDates`, so it has to follow, or the player
    // and History disagree about the same morning.
    if (routine) {
      const completedDates = nextCompletedDates({ ...routine, ...patch }, todayISO());
      if (completedDates !== undefined) patch.completedDates = completedDates;
    }
    await get().update(id, patch);
    await syncStackedHabits(id);
  },

  async reorderSteps(id, orderedStepIds) {
    const routine = current(get().routines, id);
    if (!routine) return;
    const byId = new Map(routine.steps.map((s) => [s.id, s]));
    const steps = orderedStepIds.map((sid) => byId.get(sid)).filter(Boolean) as RoutineStep[];
    // Keep any steps not present in the order list (safety) appended.
    for (const s of routine.steps) if (!orderedStepIds.includes(s.id)) steps.push(s);
    await get().update(id, { steps });
  },

  async toggleStep(routineId, stepId) {
    const routine = current(get().routines, routineId);
    if (!routine || settledAsWhole(routine)) return;
    const today = todayISO();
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
      lastCompletedOn: today,
      // Un-ticking clears the entry rather than recording a skip: a cleared
      // step is an absence, and writing it down as a decision would blur the
      // one distinction the skip design exists to keep.
      stepLog: has
        ? unlogStepEvent(routine.stepLog, stepId)
        : logStepEvent(routine.stepLog, { stepId, status: 'completed' }),
    };
    if (stoppedAtOn(routine, today)) patch.startLog = withoutStop(routine, today);
    // Auto-stamp the start time on the first action of the day, unless already
    // set — and record it durably, since `startedAt` itself does not survive
    // the night.
    if (!has && !startedToday(routine)) {
      const at = new Date().toISOString();
      patch.startedAt = at;
      patch.startLog = logStart(routine.startLog, {
        date: today,
        at,
        plannedTime: routinePlannedTime(routine),
        insteadOfRoutineId: standingInForId(get().routines, routine, today),
        // Nobody pressed Start: this is the end of the first step, not the
        // beginning of the run.
        inferred: true,
      });
    }
    patch.startLog = withPauseClosed(
      patch.startLog ?? routine.startLog,
      today,
      new Date().toISOString(),
    );
    const completedDates = nextCompletedDates({ ...routine, ...patch }, today);
    if (completedDates !== undefined) patch.completedDates = completedDates;
    await get().update(routineId, patch);
    await syncStackedHabits(routineId);
    // Un-ticking is a correction, not a win. The decision that finishes the
    // routine gets the bigger celebration — every step handled, skips
    // included, so a morning run in Lite mode gets its finish too. It used to
    // need every step *completed*, so one skipped step meant no finish at all.
    if (!has) {
      const finished = isRoutineHandled({ ...routine, ...patch } as Routine);
      void fireCompletionFeedback(finished ? 'routineFinished' : 'routineStepDone');
    }
  },

  async setStartTime(id, startedAt) {
    const routine = current(get().routines, id);
    const today = todayISO();
    // Stamp lastCompletedOn so withDailyReset keeps today's start through a
    // re-read even if no step is completed yet.
    const patch: Partial<Routine> = { startedAt, lastCompletedOn: today };
    if (routine) {
      // `startedAt` is wiped at midnight, so the durable log is written in the
      // same breath or the day's start is gone by morning. Clearing the time
      // clears the day's entry rather than recording a start with no time.
      // A correction keeps what the entry already knew: the plan it was
      // measured against (a stand-in's is the slot it inherited, not its own)
      // and whether the run was stopped.
      const existing = startOn(routine.startLog, today);
      patch.startLog = startedAt
        ? logStart(routine.startLog, {
            date: today,
            at: startedAt,
            plannedTime: existing?.plannedTime ?? routinePlannedTime(routine),
            insteadOfRoutineId: standingInForId(get().routines, routine, today),
            stoppedAt: existing?.stoppedAt,
            pauses: existing?.pauses,
            extendMs: existing?.extendMs,
          })
        : clearStartFor(routine.startLog, today);
    }
    await get().update(id, patch);
  },

  async toggleEssentialsOnly(id) {
    const routine = current(get().routines, id);
    if (!routine || settledAsWhole(routine)) return;
    // Today's steps the run asks for: Lite leaves an optional step alone — it
    // was never asked for — and a step on other days isn't there.
    const required = requiredStepsFor(routine);
    const nonEssential = required.filter((s) => !s.essential);
    if (nonEssential.length === 0 || nonEssential.length === required.length) return;
    const done = new Set(routine.completedStepIds);
    const skipped = new Set(routine.skippedStepIds ?? []);
    const leaving = isEssentialsOnly(routine);
    // Lite sets aside the non-essential steps not yet decided, and leaving it
    // takes back only those skips. It used to skip every non-essential step,
    // done or not — so a Meditation already done this morning was re-filed as
    // skipped, its "completed" entry in the step log overwritten. What was done
    // stays done either way.
    const affected = nonEssential.filter((s) =>
      leaving ? skipped.has(s.id) : !done.has(s.id) && !skipped.has(s.id),
    );
    const ids = new Set(affected.map((s) => s.id));
    const skippedStepIds = leaving
      ? [...skipped].filter((sid) => !ids.has(sid))
      : [...skipped, ...ids];
    const patch: Partial<Routine> = {
      skippedStepIds,
      lastCompletedOn: todayISO(),
      // Entering lite mode is a batch of real skip decisions; leaving it
      // withdraws them.
      stepLog: leaving
        ? affected.reduce((log, st) => unlogStepEvent(log, st.id), routine.stepLog ?? [])
        : logStepEvents(
            routine.stepLog,
            affected.map((st) => ({ stepId: st.id, status: 'skipped' as const })),
          ),
    };
    const completedDates = nextCompletedDates({ ...routine, ...patch }, todayISO());
    if (completedDates !== undefined) patch.completedDates = completedDates;
    await get().update(id, patch);
  },

  async skipStep(routineId, stepId) {
    const routine = current(get().routines, routineId);
    if (!routine || settledAsWhole(routine)) return;
    const today = todayISO();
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
      lastCompletedOn: today,
      stepLog: has
        ? unlogStepEvent(routine.stepLog, stepId)
        : logStepEvent(routine.stepLog, { stepId, status: 'skipped' }),
    };
    if (stoppedAtOn(routine, today)) patch.startLog = withoutStop(routine, today);
    patch.startLog = withPauseClosed(
      patch.startLog ?? routine.startLog,
      today,
      new Date().toISOString(),
    );
    const completedDates = nextCompletedDates({ ...routine, ...patch }, today);
    if (completedDates !== undefined) patch.completedDates = completedDates;
    await get().update(routineId, patch);
    await syncStackedHabits(routineId);
    // Only the skip is acknowledged; un-skipping is a correction. A skip that
    // settles the last open step finishes the routine, and says so.
    if (!has) {
      const finished = isRoutineHandled({ ...routine, ...patch } as Routine);
      void fireCompletionFeedback(finished ? 'routineFinished' : 'skipped');
    }
  },

  async resetCompletion(id) {
    const routine = current(get().routines, id);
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
    await syncStackedHabits(id);
  },

  async restoreDay(id, snapshot) {
    await get().update(id, { ...snapshot, lastCompletedOn: todayISO() });
    await syncStackedHabits(id);
  },

  /**
   * Let the routine go for today.
   *
   * One decision about the routine, recorded in `skippedDates`. It used to be
   * written as every step ticked — bookkeeping so the routine stopped asking —
   * and to clear the day's step log. Both lost what had happened: a routine
   * skipped after four steps showed all six ticked, its four real steps vanished
   * from the record, and Undo then had nothing to put back. Now the steps stay
   * exactly as they were; every surface reads the skip from `routineDayState`
   * and stops asking because of the skip itself.
   */
  async skipToday(id) {
    const routine = current(get().routines, id);
    if (!routine) return;
    const today = todayISO();
    if (wasReplacedOn(routine, today)) return;
    // Log the skip so History can show it after `skippedOn` resets tomorrow.
    const skippedDates = (routine.skippedDates ?? []).includes(today)
      ? routine.skippedDates
      : [...(routine.skippedDates ?? []), today];
    const patch: Partial<Routine> = { lastCompletedOn: today, skippedOn: today, skippedDates };
    // A skipped day is never logged as completed.
    const completedDates = nextCompletedDates({ ...routine, ...patch }, today);
    if (completedDates !== undefined) patch.completedDates = completedDates;
    await get().update(id, patch);
    void fireCompletionFeedback('skipped');
  },

  async unskipToday(id) {
    const routine = current(get().routines, id);
    if (!routine) return;
    const today = todayISO();
    const patch: Partial<Routine> = {
      ...stepsFromLog(routine, today),
      lastCompletedOn: today,
      skippedOn: undefined,
      skippedDates: (routine.skippedDates ?? []).filter((d) => d !== today),
      // A day no longer skipped has no reason for being skipped.
      ...(skipNoteOn(routine, today) && { skipLog: withSkipNote(routine.skipLog, today, {}) }),
    };
    const completedDates = nextCompletedDates({ ...routine, ...patch }, today);
    if (completedDates !== undefined) patch.completedDates = completedDates;
    await get().update(id, patch);
    await syncStackedHabits(id);
  },

  async setSkipReason(id, date, why) {
    const routine = current(get().routines, id);
    if (!routine || !isRoutineSkippedOn(routine, date)) return;
    await get().update(id, { skipLog: withSkipNote(routine.skipLog, date, why) });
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
   * record of what used it. Whatever of it was already done stays on record;
   * the swap is read from `swapLog`, not from its steps. The substitute takes
   * over that slot: it is stamped as started now (or keeps the start it
   * already had), and its start carries the original's planned time, so the
   * day shows both what the plan asked for and where the morning actually
   * landed.
   *
   * A routine already finished, skipped or swapped today has nothing left to
   * swap — before this, Plan B after a finish quietly erased the finish.
   */
  async swapToday(id, substituteId) {
    const all = get().routines;
    const routine = current(all, id);
    const substitute = current(all, substituteId);
    if (!routine || !substitute || routine.id === substitute.id) return;
    const { status } = routineDayState(routine, all);
    if (status === 'done' || status === 'skipped' || status === 'replaced') return;
    const today = todayISO();
    const now = new Date().toISOString();

    const replaced: Partial<Routine> = {
      lastCompletedOn: today,
      swapLog: logSwap(routine.swapLog, substitute.id, today, now),
    };
    const completedDates = nextCompletedDates({ ...routine, ...replaced }, today);
    if (completedDates !== undefined) replaced.completedDates = completedDates;
    await get().update(routine.id, replaced);

    const begun = startOn(substitute.startLog, today);
    await get().update(substitute.id, {
      startedAt: substitute.startedAt ?? now,
      lastCompletedOn: today,
      startLog: logStart(substitute.startLog, {
        ...begun,
        date: today,
        at: begun?.at ?? now,
        // The slot it inherited, not its own — a 10-minute reset run in place of
        // the 07:00 morning is measured against 07:00, because that is the time
        // the day actually asked for.
        plannedTime: routinePlannedTime(routine) ?? routinePlannedTime(substitute),
        insteadOfRoutineId: routine.id,
      }),
    });
  },

  /**
   * Take back today's swap. The original is asked for again with whatever of
   * it was done still done. The substitute stops standing in: if nothing of it
   * was run its start goes too — the swap stamped it, not a run — and if it was
   * run, it keeps its start, measured against its own plan again.
   */
  async unswapToday(id) {
    const all = get().routines;
    const routine = current(all, id);
    if (!routine) return;
    const today = todayISO();
    const swap = swapOn(routine, today);
    if (!swap) return;

    const back: Partial<Routine> = {
      ...stepsFromLog(routine, today),
      lastCompletedOn: today,
      swapLog: clearSwapFor(routine.swapLog, today),
    };
    const completedDates = nextCompletedDates({ ...routine, ...back }, today);
    if (completedDates !== undefined) back.completedDates = completedDates;
    await get().update(routine.id, back);
    await syncStackedHabits(routine.id);

    const substitute = current(get().routines, swap.withRoutineId);
    const start = substitute && startOn(substitute.startLog, today);
    if (!substitute || start?.insteadOfRoutineId !== routine.id) return;
    const ran =
      substitute.completedStepIds.length > 0 ||
      (substitute.skippedStepIds?.length ?? 0) > 0 ||
      stepEventsOn(substitute.stepLog, today).length > 0;
    await get().update(
      substitute.id,
      ran
        ? {
            lastCompletedOn: today,
            startLog: logStart(substitute.startLog, {
              ...start,
              insteadOfRoutineId: undefined,
              plannedTime: routinePlannedTime(substitute),
            }),
          }
        : {
            lastCompletedOn: today,
            startedAt: undefined,
            startLog: clearStartFor(substitute.startLog, today),
          },
    );
  },

  /**
   * End a run early, on purpose: "that's all of it I'm doing today".
   *
   * Closing the player left the routine in Up next as "4/6 steps" for the rest
   * of the day, and the only control that made it stop asking was Skip — which
   * filed a run that happened as one that didn't. A stop is recorded on the
   * day's start entry; the steps left are undecided, which is exactly what
   * Analytics already reads as "begun". A run with no start entry (a start time
   * cleared by hand) takes its start from its first decision, the same moment
   * the first tick would have stamped.
   */
  async stopToday(id) {
    const all = get().routines;
    const routine = current(all, id);
    if (!routine || routineDayState(routine, all).status !== 'inProgress') return;
    const today = todayISO();
    const now = new Date().toISOString();
    const start = startOn(routine.startLog, today);
    await get().update(id, {
      lastCompletedOn: today,
      startLog: logStart(routine.startLog, {
        ...(start ?? {
          at: stepEventsOn(routine.stepLog, today)[0]?.at ?? now,
          plannedTime: routinePlannedTime(routine),
          insteadOfRoutineId: standingInForId(all, routine, today),
        }),
        date: today,
        stoppedAt: now,
      }),
    });
  },

  async unstopToday(id) {
    const routine = current(get().routines, id);
    const today = todayISO();
    if (!routine || !stoppedAtOn(routine, today)) return;
    await get().update(id, { lastCompletedOn: today, startLog: withoutStop(routine, today) });
  },

  async pauseRun(id) {
    const routine = current(get().routines, id);
    const today = todayISO();
    const start = routine && startOn(routine.startLog, today);
    if (!routine || !start || isRunPaused(start)) return;
    const pauses = [...(start.pauses ?? []), { from: new Date().toISOString() }];
    await get().update(id, {
      lastCompletedOn: today,
      startLog: logStart(routine.startLog, { ...start, pauses }),
    });
  },

  async resumeRun(id) {
    const routine = current(get().routines, id);
    if (!routine) return;
    const today = todayISO();
    const startLog = withPauseClosed(routine.startLog, today, new Date().toISOString());
    if (startLog === routine.startLog) return;
    await get().update(id, { lastCompletedOn: today, startLog });
  },

  async extendStep(id, stepId, minutes) {
    const routine = current(get().routines, id);
    const today = todayISO();
    const start = routine && startOn(routine.startLog, today);
    if (!routine || !start || !(minutes > 0)) return;
    const extendMs = {
      ...start.extendMs,
      [stepId]: (start.extendMs?.[stepId] ?? 0) + minutes * 60_000,
    };
    await get().update(id, {
      lastCompletedOn: today,
      startLog: logStart(routine.startLog, { ...start, extendMs }),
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
    await commitWrite({
      entity: 'routines',
      kind: 'delete',
      recordId: id,
      send: () => routinesService.remove(id),
    });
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
  (s: RoutinesState) => s.routines.filter((r) => r.active).map((r) => withDailyReset(r)),
);

const byIdCache = new Map<string, { src: Routine; day: string; value: Routine }>();

/**
 * One routine, as today sees it — the daily reset applied, like the list.
 *
 * It used to return the stored record, so the player opened from a card reading
 * "0/5" this morning showed last night's "2/5". Cached per id and day so the
 * reset copy is stable between reads (a fresh object each read would re-render
 * forever) and is recomputed on the first read after midnight.
 */
export const selectRoutineById = (id: string) => (s: RoutinesState) => {
  const stored = s.routines.find((r) => r.id === id);
  if (!stored) return null;
  const day = todayISO();
  const hit = byIdCache.get(id);
  if (hit && hit.src === stored && hit.day === day) return hit.value;
  const value = withDailyReset(stored, day);
  byIdCache.set(id, { src: stored, day, value });
  return value;
};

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
  return routineLengthMinutes(routine);
}

/** True when at least one (but not every) step is marked essential — the
 *  condition under which "essentials only" mode is meaningful. */
export function hasEssentialSubset(routine: Routine): boolean {
  const required = requiredStepsFor(routine);
  const essential = required.filter((s) => s.essential).length;
  return essential > 0 && essential < required.length;
}

/**
 * In "essentials only" (Lite) mode: every non-essential step is decided, and
 * at least one of them was set aside. A non-essential step done before Lite
 * was turned on stays done, so "all of them skipped" — the old test — would
 * read a morning in Lite as not in it.
 */
export function isEssentialsOnly(routine: Routine): boolean {
  if (!hasEssentialSubset(routine)) return false;
  const nonEssential = requiredStepsFor(routine).filter((s) => !s.essential);
  const skipped = new Set(routine.skippedStepIds ?? []);
  return (
    nonEssential.every((s) => skipped.has(s.id) || routine.completedStepIds.includes(s.id)) &&
    nonEssential.some((s) => skipped.has(s.id))
  );
}

/** A step is "handled" if it's completed OR skipped. */
export function isStepHandled(routine: Routine, stepId: string): boolean {
  return (
    routine.completedStepIds.includes(stepId) || (routine.skippedStepIds ?? []).includes(stepId)
  );
}

export function routineProgress(routine: Routine): number {
  const required = requiredStepsFor(routine);
  if (required.length === 0) return 0;
  // Skipped steps count as handled so the routine can still reach 100% / "done".
  const handled = required.filter((s) => isStepHandled(routine, s.id)).length;
  return handled / required.length;
}

/** Next not-yet-handled step (for execution + dashboard). Skipped steps are
 *  handled, so the player advances past them; an optional step is never asked
 *  for, and one on other days isn't there. */
export function nextStep(routine: Routine): RoutineStep | null {
  return requiredStepsFor(routine).find((s) => !isStepHandled(routine, s.id)) ?? null;
}
