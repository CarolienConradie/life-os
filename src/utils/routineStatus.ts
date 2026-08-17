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
