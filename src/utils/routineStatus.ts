import type { ISODateString, Routine } from '@/types';

import { localDayOf } from './date';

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

/**
 * The clock time ('HH:mm') the plan calls for: the earliest time assigned to any
 * step, else the routine type's default. Undefined only for a custom type whose
 * steps carry no times — there is genuinely no planned time to report, and
 * inventing one would make every run of it "on time" by construction.
 */
export function routinePlannedTime(routine: Routine): string | undefined {
  const times = routine.steps.map((s) => s.timeBlock).filter((t): t is string => !!t);
  if (times.length > 0) return [...times].sort()[0];
  return TYPE_TIME[routine.type];
}
