import type { ISODateString, Routine } from '@/types';

import { formatClock, localDayOf, todayISO } from './date.ts';
import { requiredStepsFor, stepsFor } from './routineSteps.ts';

/**
 * Whether a routine was deliberately skipped for a given day.
 *
 * Two fields carry this, and the difference matters:
 *   • `skippedOn` describes *today* only and is cleared by the midnight daily
 *     reset, so it can't answer questions about any other date.
 *   • `skippedDates` is the durable per-day log, written by `skipToday` at the
 *     same time, and is what date-addressable views (planner, history) need.
 *
 * Checking both means this is correct for today either way, including for a
 * routine skipped before `skippedDates` existed.
 */
export function isRoutineSkippedOn(routine: Routine, date: ISODateString): boolean {
  return routine.skippedOn === date || (routine.skippedDates ?? []).includes(date);
}

/**
 * The clock time ('HH:mm') a routine actually started on `date`, or undefined
 * if it did not start that day.
 *
 * `startedAt` is stamped by the first step ticked (see `routinesStore.toggleStep`)
 * and is a full UTC timestamp, so its *local* day is what decides whether it
 * belongs to the day being asked about.
 */
export function routineStartedTimeOn(routine: Routine, date: ISODateString): string | undefined {
  if (!routine.startedAt || localDayOf(routine.startedAt) !== date) return undefined;
  const d = new Date(routine.startedAt);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Default time-of-day per built-in routine type — the fallback for a routine
 * whose steps carry no times at all, so it can still be placed on a schedule.
 *
 * Lives here rather than in the agenda builder because the *plan* is now read
 * by more than the agenda: the day timeline places against it, and every start
 * recorded from migration 0045 captures it, so a second copy could put a run on
 * record as late against a time no screen ever showed.
 */
const TYPE_TIME: Record<string, string> = {
  morning: '07:00',
  workday: '09:00',
  weekend: '10:00',
  evening: '20:00',
};

/** A routine's length on `date`: its own figure if set, else the minutes of
 *  the steps that day asks for — a step on other days, or an optional one, is
 *  not part of the plan. 0 when neither says. */
export function routineLengthMinutes(routine: Routine, date: ISODateString = todayISO()): number {
  if (routine.durationMinutes && routine.durationMinutes > 0) return routine.durationMinutes;
  return requiredStepsFor(routine, date).reduce((sum, s) => sum + (s.durationMinutes ?? 0), 0);
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const toHHmm = (minutes: number) => {
  // Kept inside the day: a done-by of 00:30 for an hour's routine starts at
  // midnight, not on the day before.
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
};

export interface RoutinePlan {
  /** 'HH:mm' the plan starts, or undefined when nothing places it. */
  start?: string;
  /** 'HH:mm' it ends: the done-by, or the start plus the routine's length. */
  end?: string;
  /** What decided the start. */
  from: 'startTime' | 'doneBy' | 'steps' | 'type' | 'none';
}

/**
 * When the routine is planned, in the order the routine itself says it:
 *
 *   1. its own start time (migration 0061);
 *   2. its done-by, the start worked back from its length — "I leave at 08:00"
 *      on an hour's routine plans a 07:00 start;
 *   3. the earliest time on a step;
 *   4. the routine type's default.
 *
 * Undefined only for a custom type with nothing to place it — there is
 * genuinely no planned time to report, and inventing one would make every run
 * of it "on time" by construction.
 */
export function routinePlan(routine: Routine, date: ISODateString = todayISO()): RoutinePlan {
  // No day of its own, so no time of its own: an on-demand routine is placed
  // by being chosen, and a time it was never meant to keep would be one its
  // runs were measured against.
  if (routine.onDemand) return { from: 'none' };
  const length = routineLengthMinutes(routine, date);
  const after = (start: string) => (length > 0 ? toHHmm(toMinutes(start) + length) : undefined);
  if (routine.startTime) {
    return { start: routine.startTime, end: after(routine.startTime), from: 'startTime' };
  }
  if (routine.doneBy) {
    return {
      start: toHHmm(toMinutes(routine.doneBy) - length),
      end: routine.doneBy,
      from: 'doneBy',
    };
  }
  const times = stepsFor(routine, date)
    .map((s) => s.timeBlock)
    .filter((t): t is string => !!t);
  if (times.length > 0) {
    const start = [...times].sort()[0]!;
    return { start, end: after(start), from: 'steps' };
  }
  const start = TYPE_TIME[routine.type];
  return start ? { start, end: after(start), from: 'type' } : { from: 'none' };
}

/**
 * The clock time ('HH:mm') the plan calls for — `routinePlan`'s start. The one
 * reading every surface takes: reminders, Up next, the Plan tab, and every
 * start recorded since migration 0045, which captures it at the time of the
 * run.
 */
export function routinePlannedTime(
  routine: Routine,
  date: ISODateString = todayISO(),
): string | undefined {
  return routinePlan(routine, date).start;
}

/** What a plan works out to, in a line: "Starts 6:57 AM to be done by 8:00
 *  AM", "7:00 AM – 8:03 AM", "Starts 7:00 AM". Null when nothing places it. */
export function describePlan(plan: RoutinePlan): string | null {
  if (!plan.start) return null;
  if (plan.from === 'doneBy') {
    return `Starts ${formatClock(plan.start)} to be done by ${formatClock(plan.end!)}`;
  }
  return plan.end
    ? `${formatClock(plan.start)} – ${formatClock(plan.end)}`
    : `Starts ${formatClock(plan.start)}`;
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Only when chosen", else `routineDaysLabel`. */
export function routineScheduleLabel(routine: Routine): string {
  return routine.onDemand ? 'Only when chosen' : routineDaysLabel(routine.days ?? []);
}

/** "Every day", or the days Monday first: "Mon · Wed · Fri". */
export function routineDaysLabel(days: number[]): string {
  if (days.length === 0) return 'Every day';
  return [...days]
    .sort((a, b) => (a === 0 ? 7 : a) - (b === 0 ? 7 : b))
    .map((d) => DAY_LABELS[d])
    .join(' · ');
}
