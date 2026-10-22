import type { ID, ISODateString, Routine, RoutineStart, RoutineSwap } from '@/types';

import { todayISO } from './date.ts';
import { isRoutineSkippedOn } from './routineStatus.ts';

/**
 * The two per-day routine logs added by migration 0045: when a routine actually
 * started, and which days it was stood down for a different one.
 *
 * Both exist for the same reason `step_log` does — the live fields are wiped at
 * midnight. `startedAt` knows this morning began at 07:12 and nothing knows
 * last Tuesday's. And a swap had no record at all: picking "run the short one
 * instead" opened the other player and left the day's plan untouched, so the
 * morning read as though the original had simply been skipped, or worse, as
 * though it were still waiting.
 *
 * ── The rule these functions enforce ────────────────────────────────────────
 *
 * **A missing entry means "not recorded", never "did not happen".** Nothing
 * here back-fills a start time or infers a swap from a routine that merely
 * happens to have run the same morning. A substitution is only a substitution
 * because the user said so.
 *
 * Pure by design — the store owns persistence, this owns the shape.
 */

// ── Start times ──────────────────────────────────────────────────────────────

/**
 * Record (or correct) the day's start time.
 *
 * Replaces the day's entry rather than appending: a routine starts once a day,
 * and "started at 6am, corrected to 7" is one person fixing a reading, not two
 * starts. Appending would double-count every correction in the on-time rate.
 */
export function logStart(
  log: RoutineStart[] | undefined,
  entry: Omit<RoutineStart, 'date'> & { date?: ISODateString },
): RoutineStart[] {
  const date = entry.date ?? todayISO();
  const kept = (log ?? []).filter((e) => e.date !== date);
  const next: RoutineStart = { ...entry, date };
  // Undefined optionals would survive into the persisted JSON as explicit
  // nulls; drop them so an absent plan reads as absent.
  if (!next.plannedTime) delete next.plannedTime;
  if (!next.insteadOfRoutineId) delete next.insteadOfRoutineId;
  if (!next.stoppedAt) delete next.stoppedAt;
  if (!next.pauses?.length) delete next.pauses;
  if (!next.extendMs || Object.keys(next.extendMs).length === 0) delete next.extendMs;
  if (!next.inferred) delete next.inferred;
  return [...kept, next];
}

/** Drop a day's start — the day was reset, so it never began. */
export function clearStartFor(
  log: RoutineStart[] | undefined,
  date: ISODateString = todayISO(),
): RoutineStart[] {
  return (log ?? []).filter((e) => e.date !== date);
}

/** The recorded start for one day, or undefined if the routine did not start
 *  then (or started before the log existed). */
export function startOn(
  log: RoutineStart[] | undefined,
  date: ISODateString,
): RoutineStart | undefined {
  return (log ?? []).find((e) => e.date === date);
}

// ── Substitutions ────────────────────────────────────────────────────────────

/** Record that `withRoutineId` ran in this routine's place on a day. */
export function logSwap(
  log: RoutineSwap[] | undefined,
  withRoutineId: ID,
  date: ISODateString = todayISO(),
  at: string = new Date().toISOString(),
): RoutineSwap[] {
  const kept = (log ?? []).filter((e) => e.date !== date);
  return [...kept, { date, withRoutineId, at }];
}

/** Withdraw a day's substitution. */
export function clearSwapFor(
  log: RoutineSwap[] | undefined,
  date: ISODateString = todayISO(),
): RoutineSwap[] {
  return (log ?? []).filter((e) => e.date !== date);
}

/** What this routine was replaced by on `date`, if anything. */
export function swapOn(routine: Routine, date: ISODateString): RoutineSwap | undefined {
  return (routine.swapLog ?? []).find((e) => e.date === date);
}

/** True when the routine gave up its slot on `date` to another routine. */
export function wasReplacedOn(routine: Routine, date: ISODateString): boolean {
  return !!swapOn(routine, date);
}

/**
 * The routine that ran in `routine`'s place on `date`, resolved against the
 * list. Undefined when there was no swap, or when the substitute has since been
 * deleted — a dangling id is not a routine, and the caller should read that as
 * "replaced by something no longer here" rather than crash.
 */
export function substituteFor(
  routines: Routine[],
  routine: Routine,
  date: ISODateString,
): Routine | undefined {
  const swap = swapOn(routine, date);
  if (!swap) return undefined;
  return routines.find((r) => r.id === swap.withRoutineId);
}

/**
 * The routines `routine` stood in for on `date`.
 *
 * The inverse lookup, and the reason the swap is stored on one side only: with
 * a `standsInFor` field on the substitute as well, the two could disagree about
 * the same morning. Scanning is cheap — a person has a handful of routines, not
 * a table of them.
 */
export function standsInFor(routines: Routine[], routine: Routine, date: ISODateString): Routine[] {
  return routines.filter((r) => swapOn(r, date)?.withRoutineId === routine.id);
}

/** True when the routine ran on `date` only because it replaced another — which
 *  is what earns it a place in that day's plan even when it isn't scheduled. */
export function isStandingInOn(
  routines: Routine[],
  routine: Routine,
  date: ISODateString,
): boolean {
  return standsInFor(routines, routine, date).length > 0;
}

/**
 * Settled for `date` without being run: skipped outright, or replaced.
 *
 * The filter every "what is still asking for me today" surface wants. The two
 * are deliberately separate in the *record* — a replaced day used its slot and a
 * skipped day did not, and the analytics need to tell them apart — but to a
 * queue of things still to do they are the same answer.
 */
export function isRoutineStoodDownOn(routine: Routine, date: ISODateString): boolean {
  return isRoutineSkippedOn(routine, date) || wasReplacedOn(routine, date);
}

/**
 * How one day's routine outcomes read in a log: what was finished, what was
 * set aside, and what was swapped for what.
 *
 * Pure and outside the screen so the three-way split can be tested directly —
 * the same separation `agenda.ts` and `taskViews.ts` already use. The label for
 * a replacement is built here rather than at the render site because it is the
 * one line that has to resolve a second routine by id, and a dangling id must
 * read as a sentence rather than as a uuid.
 */
export interface RoutineDayLog {
  completed: string[];
  skipped: string[];
  /** "Morning flow → Ten-minute reset", one per replacement. */
  replaced: string[];
}

export function routineLogByDate(routines: Routine[]): Map<ISODateString, RoutineDayLog> {
  const byDate = new Map<ISODateString, RoutineDayLog>();
  const entry = (date: ISODateString): RoutineDayLog => {
    const existing = byDate.get(date);
    if (existing) return existing;
    const fresh: RoutineDayLog = { completed: [], skipped: [], replaced: [] };
    byDate.set(date, fresh);
    return fresh;
  };

  for (const routine of routines) {
    for (const date of routine.skippedDates ?? []) entry(date).skipped.push(routine.name);
    for (const date of routine.completedDates ?? []) entry(date).completed.push(routine.name);
    // A replacement is its own line, not a skip: the day used the slot, and the
    // log should say what used it.
    for (const swap of routine.swapLog ?? []) {
      const instead = routines.find((r) => r.id === swap.withRoutineId)?.name;
      entry(swap.date).replaced.push(
        `${routine.name} \u2192 ${instead ?? 'a routine since deleted'}`,
      );
    }
  }
  return byDate;
}
