import type { ISODateString, Routine } from '@/types';

import { buildRoutineRuns, type RoutineDay, runTiming } from './analytics/routines';
import { todayISO } from './date';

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
}

/** How far back the list looks for its runs. */
const LOOKBACK_DAYS = 91;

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
  return run.days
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
      };
    });
}
