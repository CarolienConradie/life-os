import type { ISODateString, Routine, RoutineStepEvent } from '@/types';

import { ON_TIME_MINUTES } from './analytics/routines';
import { stepEventsOn } from './completionLog';
import { formatClock, todayISO } from './date';
import {
  atOn,
  DONE_BY_WINDOW_MIN,
  isRunPaused,
  minutesPastDoneBy,
  routineClock,
} from './routineClock';
import { startOn } from './routineHistory';
import { routinePlan } from './routineStatus';
import { requiredStepsFor } from './routineSteps';

/**
 * The rough-day offer: the way through, offered at the moment it is needed
 * rather than as a pill you have to remember is there.
 *
 * It comes up when you open a routine 15 minutes or more after its start
 * (`ON_TIME_MINUTES`, the line Analytics draws for "on time"), or any time at
 * all past it when the routine has a done-by — that is an edge, not a habit; when
 * a run under way is heading past its done-by, or 15 minutes past its plan
 * without one; and after two steps set aside in a row. It offers essentials
 * only, Plan B, or keep going, and the player shows it once a run.
 *
 * Only a time you chose counts: a start, a done-by or a step's own time. The
 * routine type's default 7:00 puts a morning routine in the day, but nobody
 * picked it, and "running 40 min behind" a time you never set is a scold.
 *
 * Hours away from the plan — a morning routine opened after lunch — it says
 * nothing: that is a different part of the day, not a late start.
 */

export type RoughDayReason = 'behind' | 'pastDoneBy' | 'skips';

export interface RoughDayOffer {
  reason: RoughDayReason;
  /** "Running 20 min behind". A fact about the clock; never "late". */
  headline: string;
  /** Essentials only, when it has something to set aside: the minutes the
   *  essential steps left would take (null when they have no lengths). */
  essentials: { minutes: number | null } | null;
}

export interface RoughDayOfferInput {
  now: number;
  date?: ISODateString;
  /** A Plan B is there to switch to. */
  planB: boolean;
}

/** The offer for `routine` now, or null. Assumes the routine is due and open
 *  on `date`; the caller knows its day. */
export function roughDayOffer(
  routine: Routine,
  { now, date = todayISO(), planB }: RoughDayOfferInput,
): RoughDayOffer | null {
  const essentials = essentialsOnOffer(routine, now, date);
  // A card that can only say "keep going" is a nag, not an offer.
  if (!essentials && !planB) return null;
  const why = whyOffer(routine, now, date);
  return why ? { ...why, essentials } : null;
}

function whyOffer(
  routine: Routine,
  now: number,
  date: ISODateString,
): Pick<RoughDayOffer, 'reason' | 'headline'> | null {
  const plan = routinePlan(routine, date);
  const chosen = plan.from !== 'type' && plan.from !== 'none';
  const start = startOn(routine.startLog, date);

  if (!start) {
    if (!chosen || !plan.start) return null;
    const behind = Math.round((now - atOn(date, plan.start)) / 60_000);
    const from = routine.doneBy ? 1 : ON_TIME_MINUTES;
    if (behind < from || behind > DONE_BY_WINDOW_MIN) return null;
    return { reason: 'behind', headline: `Running ${behind} min behind` };
  }

  // Paused, or walked away from: the clock's projection says nothing about
  // the pace, so neither does the offer.
  if (start.stoppedAt || isRunPaused(start)) return null;
  const clock = routineClock(routine, now, date);
  if (!clock || clock.left) return null;

  if (chosen && routine.doneBy) {
    const past = minutesPastDoneBy(routine, clock.endsAt, date);
    if (past !== undefined && past > 0 && past <= DONE_BY_WINDOW_MIN) {
      return {
        reason: 'pastDoneBy',
        headline: `Finishing ${past} min past ${formatClock(routine.doneBy)}`,
      };
    }
  } else if (chosen && plan.end) {
    const behind = Math.round((clock.endsAt - atOn(date, plan.end)) / 60_000);
    if (behind >= ON_TIME_MINUTES && behind <= DONE_BY_WINDOW_MIN) {
      return { reason: 'behind', headline: `Running ${behind} min behind` };
    }
  }

  if (twoSetAsideInARow(routine, date)) {
    return { reason: 'skips', headline: 'Two steps set aside in a row' };
  }
  return null;
}

/**
 * The last two decisions of the day were each one step set aside. Steps decided
 * together share a moment — essentials only sets aside every non-essential
 * step at once — and that is one choice, not a run of skips.
 */
function twoSetAsideInARow(routine: Routine, date: ISODateString): boolean {
  const decisions: RoutineStepEvent[][] = [];
  for (const e of stepEventsOn(routine.stepLog, date)) {
    const last = decisions[decisions.length - 1];
    if (last && last[0]!.at === e.at) last.push(e);
    else decisions.push([e]);
  }
  const lastTwo = decisions.slice(-2);
  return lastTwo.length === 2 && lastTwo.every((d) => d.length === 1 && d[0]!.status === 'skipped');
}

/** Essentials only, if it would set anything aside: some non-essential step is
 *  still undecided. How long the essentials left take, from the run's clock
 *  once it is going. */
function essentialsOnOffer(
  routine: Routine,
  now: number,
  date: ISODateString,
): RoughDayOffer['essentials'] {
  const handled = new Set([...routine.completedStepIds, ...(routine.skippedStepIds ?? [])]);
  const required = requiredStepsFor(routine, date);
  const essentialLeft = required.filter((s) => s.essential && !handled.has(s.id));
  if (essentialLeft.length === 0) return null;
  if (!required.some((s) => !s.essential && !handled.has(s.id))) return null;
  const clock = routineClock(routine, now, date);
  const minutes =
    clock?.essentialsEndsAt != null
      ? Math.ceil((clock.essentialsEndsAt - now) / 60_000)
      : essentialLeft.reduce((t, s) => t + (s.durationMinutes ?? 0), 0);
  return { minutes: minutes > 0 ? minutes : null };
}
