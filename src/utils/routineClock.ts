import type { ISODateString, Routine, RoutineStart, RoutineStep } from '@/types';

import { stepEventsOn } from './completionLog';
import { todayISO } from './date';
import { startOn } from './routineHistory';

/**
 * The clock behind the timed player, read entirely off timestamps already on
 * the record — the day's start, each step's decision, the pauses and the
 * minutes added — so it survives a reload, a locked phone and a switch to
 * another device, and a test can pin it to any moment.
 *
 * A step began when the step before it was decided (or when the run started,
 * for the first decision of the day): the same rule Analytics' run timing uses,
 * so the countdown and "how long it takes" measure the same minutes.
 */

export interface RunClock {
  /** The step on now — the first one not yet completed or skipped. */
  step: RoutineStep;
  /** When it began, in ms. */
  stepBeganAt: number;
  /** Time on it so far, pauses left out. */
  elapsedMs: number;
  /** Its length plus any minutes added; null when it has no length. */
  plannedMs: number | null;
  /** Planned minus elapsed — negative once it has run over. Null without a length. */
  remainingMs: number | null;
  paused: boolean;
  /** When the run finishes if every step left takes its length, from now. */
  endsAt: number;
  /** The same with only the essential steps left — null without an essential subset. */
  essentialsEndsAt: number | null;
  /** Steps left with no length: the projection is "at least" while any remain. */
  untimed: number;
  /** On this step longer than a step takes: the run was left and come back to.
   *  A countdown then would only say how long ago that was. */
  left: boolean;
}

/** A step open this long was walked away from — the same line Analytics draws
 *  (`STEP_LEFT_MINUTES`), kept here as a number so the two files don't import
 *  each other. */
const STEP_LEFT_MS = 120 * 60_000;

const ms = (iso: string) => new Date(iso).getTime();

/** Paused time inside [from, to]. An open pause runs to `to`. */
export function pausedWithin(start: RoutineStart | undefined, from: number, to: number): number {
  let total = 0;
  for (const p of start?.pauses ?? []) {
    const a = Math.max(ms(p.from), from);
    const b = Math.min(p.to ? ms(p.to) : to, to);
    if (b > a) total += b - a;
  }
  return total;
}

export function isRunPaused(start: RoutineStart | undefined): boolean {
  const last = start?.pauses?.[start.pauses.length - 1];
  return !!last && !last.to;
}

/** A step's length with any minutes added, in ms; null when it has no length. */
function stepMs(step: RoutineStep, start: RoutineStart | undefined): number | null {
  if (!step.durationMinutes) return null;
  return step.durationMinutes * 60_000 + (start?.extendMs?.[step.id] ?? 0);
}

/**
 * The clock for a run under way on `date`, or null when there is none: not
 * started, or every step decided.
 */
export function routineClock(
  routine: Routine,
  now: number,
  date: ISODateString = todayISO(),
): RunClock | null {
  const start = startOn(routine.startLog, date);
  if (!start) return null;
  const handled = new Set([...routine.completedStepIds, ...(routine.skippedStepIds ?? [])]);
  const open = routine.steps.filter((s) => !handled.has(s.id));
  const step = open[0];
  if (!step) return null;

  const decisions = stepEventsOn(routine.stepLog, date);
  const lastDecision = decisions[decisions.length - 1];
  const stepBeganAt = Math.max(ms(start.at), lastDecision ? ms(lastDecision.at) : -Infinity);
  const elapsedMs = Math.max(0, now - stepBeganAt - pausedWithin(start, stepBeganAt, now));
  const plannedMs = stepMs(step, start);
  const remainingMs = plannedMs === null ? null : plannedMs - elapsedMs;

  const rest = open.slice(1);
  const left = (steps: RoutineStep[]) => steps.reduce((t, s) => t + (stepMs(s, start) ?? 0), 0);
  const current = Math.max(0, remainingMs ?? 0);
  const essentials =
    routine.steps.some((s) => s.essential) && routine.steps.some((s) => !s.essential);

  return {
    step,
    stepBeganAt,
    elapsedMs,
    plannedMs,
    remainingMs,
    paused: isRunPaused(start),
    endsAt: now + current + left(rest),
    essentialsEndsAt: essentials
      ? now + (step.essential ? current : 0) + left(rest.filter((s) => s.essential))
      : null,
    untimed: open.filter((s) => !s.durationMinutes).length,
    left: elapsedMs > STEP_LEFT_MS,
  };
}

/** "4:32", "12:05", "1:02:10" — a countdown or a count up. */
export function formatClockMs(value: number): string {
  const total = Math.round(Math.abs(value) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
