import type { ISODateString, Routine, RoutineSkipNote } from '@/types';

import { buildRoutineRuns, type RoutineDay, runTiming } from './analytics/routines';
import { addDays, todayISO } from './date';
import { startOn } from './routineHistory';
import { skipNoteOn } from './routineSkip';
import { isStepOn } from './routineSteps';

/**
 * A routine's own page reads Analytics rather than counting for itself, so the
 * two can never give one routine two answers.
 *
 * `buildRoutineFindings` speaks for the six busiest routines; asked about one,
 * it is handed that routine and the routines its days involve — what stood in
 * for it, and what it stood in for — which is everything its findings read.
 */
export function routinesFor(routine: Routine, routines: Routine[]): Routine[] {
  const related = new Set<string>([routine.id]);
  for (const swap of routine.swapLog ?? []) related.add(swap.withRoutineId);
  for (const other of routines) {
    if ((other.swapLog ?? []).some((s) => s.withRoutineId === routine.id)) related.add(other.id);
  }
  return routines.filter((r) => related.has(r.id));
}

/** One day in the last-runs list. */
export interface RunLogRow extends RoutineDay {
  /** A finished run's length in whole minutes, when there is an honest one. */
  minutes?: number;
  /** The steps set aside that day, by name, on a day that began. */
  setAside: string[];
  /** What ran in its place, on a replaced day. */
  substituteName?: string;
  /** What it ran in place of, on a stand-in day. */
  standingInForName?: string;
  /** Why it was skipped, on a skipped day that says (0064). */
  skipNote?: RoutineSkipNote;
}

/** How far back the list looks for its runs. */
const LOOKBACK_DAYS = 91;

const clockOf = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * The days an on-demand routine was run because it was chosen. Analytics reads
 * a routine's due days and the days it stood in; one with no days of its own is
 * mostly run on neither, and its page would otherwise list only the times it
 * was a Plan B. No planned time: it had none to keep.
 */
function chosenDays(
  routine: Routine,
  known: RoutineDay[],
  from: ISODateString,
  today: ISODateString,
): RoutineDay[] {
  const have = new Set(known.map((d) => d.date));
  const dates = new Set([
    ...(routine.startLog ?? []).map((e) => e.date),
    ...(routine.completedDates ?? []),
  ]);
  return [...dates]
    .filter((date) => date >= from && date <= today && !have.has(date))
    .map((date) => {
      const start = startOn(routine.startLog, date);
      const finished = (routine.completedDates ?? []).includes(date);
      const day: RoutineDay = {
        date,
        outcome: finished ? 'finished' : 'started',
        scheduled: false,
        standIn: false,
        ...(start && { startedTime: clockOf(start.at) }),
      };
      if (!finished) {
        const decided = new Set(
          (routine.stepLog ?? []).filter((e) => e.date === date).map((e) => e.stepId),
        );
        const idx = routine.steps.findIndex(
          (s) => isStepOn(s, date) && !s.optional && !decided.has(s.id),
        );
        if (idx > 0) day.stoppedAtStep = idx + 1;
      }
      return day;
    });
}

/**
 * The routine's last `count` days — each one it was due or ran, newest first.
 * Days nothing was recorded on are in it, saying so: a list of only the good
 * mornings would be a highlight reel, not a record.
 */
export function routineRunLog(
  routine: Routine,
  routines: Routine[],
  today: ISODateString = todayISO(),
  count = 14,
): RunLogRow[] {
  const run = buildRoutineRuns(routinesFor(routine, routines), LOOKBACK_DAYS, today).find(
    (r) => r.routine.id === routine.id,
  );
  if (!run) return [];
  const names = new Map(routines.map((r) => [r.id, r.name]));
  const titles = new Map(routine.steps.map((s) => [s.id, s.title]));
  const days = routine.onDemand
    ? [
        ...run.days,
        ...chosenDays(routine, run.days, addDays(today, -(LOOKBACK_DAYS - 1)), today),
      ].sort((a, b) => (a.date < b.date ? -1 : 1))
    : run.days;
  return days
    .slice(-count)
    .reverse()
    .map((day) => {
      const began = day.outcome === 'finished' || day.outcome === 'started';
      const total =
        day.outcome === 'finished' ? runTiming(routine, day.date).totalMinutes : undefined;
      const setAside = began
        ? (routine.stepLog ?? [])
            .filter((e) => e.date === day.date && e.status === 'skipped')
            .map((e) => titles.get(e.stepId))
            .filter((t): t is string => !!t)
        : [];
      const standingInFor = day.standIn
        ? routines.find((r) =>
            (r.swapLog ?? []).some((s) => s.date === day.date && s.withRoutineId === routine.id),
          )
        : undefined;
      return {
        ...day,
        ...(total !== undefined && { minutes: Math.max(1, Math.round(total)) }),
        setAside,
        ...(day.substituteId && { substituteName: names.get(day.substituteId) }),
        ...(standingInFor && { standingInForName: standingInFor.name }),
        ...(day.outcome === 'skipped' &&
          skipNoteOn(routine, day.date) && { skipNote: skipNoteOn(routine, day.date) }),
      };
    });
}
