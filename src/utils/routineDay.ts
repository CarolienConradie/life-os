import type { ISODateString, Routine } from '@/types';

import { todayISO } from './date.ts';
import { standsInFor, startOn, substituteFor, wasReplacedOn } from './routineHistory.ts';
import { isRoutineSkippedOn } from './routineStatus.ts';
import { requiredStepsFor, stepsFor } from './routineSteps.ts';

/**
 * Where one routine stands today, as every surface should read it.
 *
 * Five places used to work this out for themselves — the Routines tab card, the
 * player, Today's routines, Up next and the day's progress — and they disagreed.
 * A routine swapped out for its Plan B read "6/6 done" on its card, with a full
 * green bar, because the swap marked every step handled as bookkeeping and the
 * card only knew how to count steps. The sidebar then reported it as the day's
 * one completed routine. This is the single answer they all take instead.
 */

/** The live fields a new day starts from. */
export const NEW_DAY: Pick<Routine, 'completedStepIds' | 'skippedStepIds'> & {
  skippedOn: undefined;
  startedAt: undefined;
} = {
  completedStepIds: [],
  skippedStepIds: [],
  skippedOn: undefined,
  startedAt: undefined,
};

/**
 * The routine with yesterday's live state cleared, when it is yesterday's.
 *
 * `completedStepIds`, `skippedStepIds`, `skippedOn` and `startedAt` describe one
 * day, stamped by `lastCompletedOn`. Anything that reads them must read them
 * through this, or a step ticked last night is still ticked this morning — and
 * the first tap of the day adopts the rest of yesterday as today's.
 *
 * Returns the same object when nothing needs clearing, so a selector built on it
 * stays referentially stable.
 */
export function withDailyReset(routine: Routine, today: ISODateString = todayISO()): Routine {
  if (routine.lastCompletedOn === today) return routine;
  const stale =
    routine.completedStepIds.length > 0 ||
    (routine.skippedStepIds?.length ?? 0) > 0 ||
    routine.skippedOn !== undefined ||
    routine.startedAt !== undefined;
  return stale ? { ...routine, ...NEW_DAY } : routine;
}

/** Whether the routine's own days include `date` (no days = every day). An
 *  on-demand routine has no days of its own: it is never scheduled, only
 *  chosen or standing in. */
export function isRoutineScheduledOn(routine: Routine, date: ISODateString): boolean {
  if (routine.onDemand) return false;
  return routine.days.length === 0 || routine.days.includes(new Date(`${date}T00:00:00`).getDay());
}

/** When the run was ended early on `date` ("Stop here"), if it was. */
export function stoppedAtOn(routine: Routine, date: ISODateString): string | undefined {
  return startOn(routine.startLog, date)?.stoppedAt;
}

export type RoutineDayStatus =
  /** Nothing yet. */
  | 'notStarted'
  /** Begun: a start recorded or a step decided, and steps still open. */
  | 'inProgress'
  /** Begun, then ended early on purpose. The rest is left undecided. */
  | 'stopped'
  /** Every step completed or skipped. */
  | 'done'
  /** Let go for the day, nothing run in its place. */
  | 'skipped'
  /** Another routine ran in its slot. */
  | 'replaced';

export interface RoutineDayState {
  status: RoutineDayStatus;
  /** On its own days, or standing in for a routine that was. */
  due: boolean;
  /** Settled for the day: nothing left to ask of it. */
  settled: boolean;
  /** What ran in its place, when replaced — undefined if since deleted. */
  replacedBy?: Routine;
  /** The routine it is running instead of, when standing in. */
  standingInFor?: Routine;
  /** Today's steps, counted against the steps it has now. */
  completed: number;
  skipped: number;
  handled: number;
  total: number;
}

/**
 * Today's picture of one routine. `routines` is every routine, to resolve a
 * swap in either direction.
 *
 * Replaced and skipped are read before the steps, because they are decisions
 * about the routine rather than about its steps: a routine skipped after two
 * steps keeps those two steps on record, but it is skipped.
 */
export function routineDayState(
  routine: Routine,
  routines: Routine[],
  date: ISODateString = todayISO(),
): RoutineDayState {
  const r = withDailyReset(routine, date);
  // The day's steps: a step on other days isn't there. Of those, the optional
  // ones count when done but aren't asked for, so `handled` and `total` are
  // the steps the run needs.
  const ids = new Set(stepsFor(r, date).map((s) => s.id));
  const done = new Set(r.completedStepIds.filter((id) => ids.has(id)));
  const skipped = new Set((r.skippedStepIds ?? []).filter((id) => ids.has(id) && !done.has(id)));
  const required = requiredStepsFor(r, date);
  const total = required.length;
  const handled = required.filter((s) => done.has(s.id) || skipped.has(s.id)).length;
  const standingInFor = standsInFor(routines, r, date)[0];
  const started = !!startOn(r.startLog, date) || r.startedAt !== undefined;

  const status: RoutineDayStatus = wasReplacedOn(r, date)
    ? 'replaced'
    : isRoutineSkippedOn(r, date)
      ? 'skipped'
      : total > 0 && handled === total
        ? 'done'
        : stoppedAtOn(r, date)
          ? 'stopped'
          : handled > 0 || started
            ? 'inProgress'
            : 'notStarted';

  return {
    status,
    due: isRoutineScheduledOn(r, date) || !!standingInFor,
    settled: status !== 'notStarted' && status !== 'inProgress',
    replacedBy: status === 'replaced' ? substituteFor(routines, r, date) : undefined,
    standingInFor,
    completed: done.size,
    skipped: skipped.size,
    handled,
    total,
  };
}

export interface RoutineDayTally {
  done: number;
  /** Routines still asked of the day: due, and not skipped, swapped or stopped. */
  counted: number;
  skipped: number;
  replaced: number;
  stopped: number;
}

/**
 * The day's routines as a count, the way habits count theirs: a routine set
 * aside on purpose — skipped, swapped or stopped early — leaves both halves of
 * "N of M done" and is named instead. Counting a swapped-out routine as done
 * claimed a routine that never ran; counting it as not done made the swap look
 * like falling behind.
 */
export function tallyRoutineDays(states: RoutineDayState[]): RoutineDayTally {
  const tally: RoutineDayTally = { done: 0, counted: 0, skipped: 0, replaced: 0, stopped: 0 };
  for (const s of states) {
    if (s.status === 'skipped') tally.skipped += 1;
    else if (s.status === 'replaced') tally.replaced += 1;
    else if (s.status === 'stopped') tally.stopped += 1;
    else {
      tally.counted += 1;
      if (s.status === 'done') tally.done += 1;
    }
  }
  return tally;
}

/** "1 of 2 done · 1 swapped". */
export function routineTallyCaption(t: RoutineDayTally): string {
  return [
    t.counted > 0 ? `${t.done} of ${t.counted} done` : null,
    t.skipped > 0 ? `${t.skipped} skipped` : null,
    t.replaced > 0 ? `${t.replaced} swapped` : null,
    t.stopped > 0 ? `${t.stopped} stopped early` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
