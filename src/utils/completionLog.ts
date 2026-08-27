import type { HabitCompletion, ID, ISODateString, RoutineStepEvent } from '@/types';

import { todayISO } from './date';

/**
 * The two append-only logs added by migration 0043: *when* a habit was
 * completed, and how a routine's steps actually went on a given day.
 *
 * Both answer questions the older fields structurally cannot. `completedDates`
 * knows a habit happened on the 12th but not that it happened at 06:40;
 * `completedStepIds` knows today's progress but is wiped at midnight, so last
 * Tuesday's is unrecoverable.
 *
 * ── The rule these functions exist to enforce ───────────────────────────────
 *
 * **A missing entry means "not recorded", never "did not happen".** Every
 * completion logged before 0043 has no time and never will. Nothing here
 * back-fills, infers or defaults a timestamp: a completion with no entry is
 * excluded from any time-of-day analysis rather than being placed at some
 * plausible hour. Inventing an hour would put fabricated precision into the
 * dataset, which is the one thing the research schema is built to prevent.
 *
 * Pure by design — the stores own persistence, these own the shape.
 */

// ── Habit completion times ───────────────────────────────────────────────────

/**
 * Record the time of one completion.
 *
 * Appends rather than replaces: `completedDates` is a multiset, so a habit with
 * `targetPerPeriod > 1` legitimately holds several entries for one date and
 * each is a separate observation.
 */
export function logCompletion(
  log: HabitCompletion[] | undefined,
  date: ISODateString = todayISO(),
  at: string = new Date().toISOString(),
): HabitCompletion[] {
  return [...(log ?? []), { date, at }];
}

/**
 * Log a completion **only when it happened today**.
 *
 * Ticking off Tuesday's habit on Thursday is a real completion, so it belongs
 * in `completedDates` — but "now" is Thursday evening and says nothing about
 * when Tuesday's actually happened. Recording it anyway would put a fabricated
 * hour into the one dataset built to answer time-of-day questions, so a
 * back-dated completion is deliberately logged with no time at all.
 */
export function logCompletionAt(
  log: HabitCompletion[] | undefined,
  date: ISODateString,
  today: ISODateString = todayISO(),
  at: string = new Date().toISOString(),
): HabitCompletion[] {
  if (date !== today) return log ?? [];
  return logCompletion(log, date, at);
}

/**
 * Drop the most recent entry for `date`, mirroring `removeCompletion`.
 *
 * Un-ticking removes the last completion logged for that day, so the log stays
 * parallel to `completedDates` count-for-count from 0043 onward.
 */
export function unlogCompletion(
  log: HabitCompletion[] | undefined,
  date: ISODateString = todayISO(),
): HabitCompletion[] {
  const entries = log ?? [];
  let idx = -1;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i]!.date === date) {
      idx = i;
      break;
    }
  }
  if (idx === -1) return entries;
  return [...entries.slice(0, idx), ...entries.slice(idx + 1)];
}

/**
 * Completion *times* for one date, oldest first — distinct from `completionsOn`
 * in `streak.ts`, which counts how many times the habit was done that day.
 *
 * Returns fewer entries than the habit was completed that day whenever some of
 * those completions predate 0043. Callers reporting a count must count
 * `completedDates`, not this.
 */
export function completionTimesOn(
  log: HabitCompletion[] | undefined,
  date: ISODateString,
): HabitCompletion[] {
  return (log ?? []).filter((c) => c.date === date).sort((a, b) => (a.at < b.at ? -1 : 1));
}

// ── Routine step outcomes ────────────────────────────────────────────────────

/**
 * Record a step's outcome for a day, replacing any earlier decision on that
 * same step and day.
 *
 * Replacement rather than append is right here and wrong for habits: a step is
 * a single yes/no per day, and toggling it completed → skipped → completed is
 * one person changing their mind, not three observations.
 */
export function logStepEvent(
  log: RoutineStepEvent[] | undefined,
  event: { stepId: ID; status: RoutineStepEvent['status'] },
  date: ISODateString = todayISO(),
  at: string = new Date().toISOString(),
): RoutineStepEvent[] {
  const kept = (log ?? []).filter((e) => !(e.date === date && e.stepId === event.stepId));
  return [...kept, { date, stepId: event.stepId, status: event.status, at }];
}

/** Remove a step's entry for a day — the step was un-ticked, not re-decided. */
export function unlogStepEvent(
  log: RoutineStepEvent[] | undefined,
  stepId: ID,
  date: ISODateString = todayISO(),
): RoutineStepEvent[] {
  return (log ?? []).filter((e) => !(e.date === date && e.stepId === stepId));
}

/** Apply several step outcomes for one day at once (e.g. essentials-only). */
export function logStepEvents(
  log: RoutineStepEvent[] | undefined,
  events: { stepId: ID; status: RoutineStepEvent['status'] }[],
  date: ISODateString = todayISO(),
  at: string = new Date().toISOString(),
): RoutineStepEvent[] {
  return events.reduce((acc, e) => logStepEvent(acc, e, date, at), log ?? []);
}

/** Drop every entry for one day — the day was reset or the whole routine was
 *  skipped, so no step was individually decided. */
export function clearStepLogFor(
  log: RoutineStepEvent[] | undefined,
  date: ISODateString = todayISO(),
): RoutineStepEvent[] {
  return (log ?? []).filter((e) => e.date !== date);
}

/** Every entry for one day, in the order the steps were decided. */
export function stepEventsOn(
  log: RoutineStepEvent[] | undefined,
  date: ISODateString,
): RoutineStepEvent[] {
  return (log ?? []).filter((e) => e.date === date).sort((a, b) => (a.at < b.at ? -1 : 1));
}
