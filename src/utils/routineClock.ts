import type { ISODateString, Routine, RoutineStart, RoutineStep } from '@/types';

import { stepEventsOn } from './completionLog';
import { formatClock, todayISO } from './date';
import { startOn } from './routineHistory';
import { routineLengthMinutes, routinePlan } from './routineStatus';
import { requiredStepsFor } from './routineSteps';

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
  // The steps the run asks for today: an optional step or one on other days
  // has no turn on the clock.
  const required = requiredStepsFor(routine, date);
  const open = required.filter((s) => !handled.has(s.id));
  const step = open[0];
  if (!step) return null;

  // Setting aside a step further down takes no time — essentials only does it
  // to every non-essential step at once — so it does not restart the step
  // you are on. It did: entering Lite put a step with six minutes left back
  // to its full fifteen, and pushed the finish out with it.
  const order = new Map(routine.steps.map((s, i) => [s.id, i]));
  const position = order.get(step.id)!;
  const decisions = stepEventsOn(routine.stepLog, date).filter(
    (e) => e.status !== 'skipped' || (order.get(e.stepId) ?? -1) < position,
  );
  const lastDecision = decisions[decisions.length - 1];
  const stepBeganAt = Math.max(ms(start.at), lastDecision ? ms(lastDecision.at) : -Infinity);
  const elapsedMs = Math.max(0, now - stepBeganAt - pausedWithin(start, stepBeganAt, now));
  const plannedMs = stepMs(step, start);
  const remainingMs = plannedMs === null ? null : plannedMs - elapsedMs;

  const rest = open.slice(1);
  const left = (steps: RoutineStep[]) => steps.reduce((t, s) => t + (stepMs(s, start) ?? 0), 0);
  const current = Math.max(0, remainingMs ?? 0);
  const essentials = required.some((s) => s.essential) && required.some((s) => !s.essential);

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

/** 'HH:mm' on `date`, in ms. */
export function atOn(date: ISODateString, hhmm: string): number {
  return new Date(`${date}T${hhmm}:00`).getTime();
}

const clockOfMs = (ms: number) => {
  const d = new Date(ms);
  return formatClock(
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
  );
};

/** Against the routine's done-by, in whole minutes: positive past it, negative
 *  to spare. Undefined without a done-by. */
export function minutesPastDoneBy(
  routine: Routine,
  finishAt: number,
  date: ISODateString = todayISO(),
): number | undefined {
  if (!routine.doneBy) return undefined;
  return Math.round((finishAt - atOn(date, routine.doneBy)) / 60_000);
}

/** How far from a done-by still means something to say. Hours past it — a
 *  morning routine's 08:00 looked at in the evening — the comparison is gone,
 *  and "655 min past 8:00" would be noise. */
export const DONE_BY_WINDOW_MIN = 120;

/** ", 6 min past 8:00 AM" / ", 4 min to spare" — or nothing, without a done-by
 *  or once it is hours away either side. */
export function doneByPhrase(routine: Routine, past: number | undefined): string {
  if (past === undefined || !routine.doneBy || Math.abs(past) > DONE_BY_WINDOW_MIN) return '';
  return past > 0 ? `, ${past} min past ${formatClock(routine.doneBy)}` : `, ${-past} min to spare`;
}

/**
 * What the day's plan says about a routine not yet started: when to start, or —
 * once that has passed — when starting now would finish, and against a
 * done-by, by how much. "Starting now finishes 8:06 AM, 6 min past 8:00 AM ·
 * Essentials 7:52 AM". Null when nothing places the routine in the day.
 *
 * A fact about the clock, said the same way on the player and on Today; it
 * never calls the person late.
 */
export function planLine(
  routine: Routine,
  now: number,
  date: ISODateString = todayISO(),
): string | null {
  const plan = routinePlan(routine, date);
  if (!plan.start) return null;
  const doneBy = routine.doneBy ? formatClock(routine.doneBy) : null;
  if (now <= atOn(date, plan.start)) {
    return doneBy
      ? `Start by ${formatClock(plan.start)} to be done by ${doneBy}`
      : `Starts ${formatClock(plan.start)}`;
  }
  const length = routineLengthMinutes(routine, date);
  if (length <= 0) return doneBy ? `To be done by ${doneBy}` : null;
  const finishAt = now + length * 60_000;
  const past = minutesPastDoneBy(routine, finishAt, date);
  const required = requiredStepsFor(routine, date);
  const essential = required.filter((s) => s.essential);
  const essentialsMin =
    essential.length > 0 && essential.length < required.length
      ? essential.reduce((t, s) => t + (s.durationMinutes ?? 0), 0)
      : 0;
  const against = doneByPhrase(routine, past);
  const essentials =
    past !== undefined && past > 0 && past <= DONE_BY_WINDOW_MIN && essentialsMin > 0
      ? ` · Essentials ${clockOfMs(now + essentialsMin * 60_000)}`
      : '';
  return `Starting now finishes ${clockOfMs(finishAt)}${against}${essentials}`;
}
