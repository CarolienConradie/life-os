import type { ISODateString, Routine } from '@/types';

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
 * and is a full timestamp, so the date half is what decides whether it belongs
 * to the day being asked about.
 */
export function routineStartedTimeOn(routine: Routine, date: ISODateString): string | undefined {
  if (!routine.startedAt || routine.startedAt.slice(0, 10) !== date) return undefined;
  const d = new Date(routine.startedAt);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
