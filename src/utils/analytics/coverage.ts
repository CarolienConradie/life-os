import type { DailyStateCheckIn, ISODateString, MoodCheckIn } from '@/types';

import { addDays, todayISO } from '../date';
import { type Finding, finding } from './gate';
import { longestRun } from './runs';

/**
 * Is the logging rate falling?
 *
 * The one finding on this page that is *about the page*. Everything else here
 * describes a month of a life; this describes how much of that month the
 * instrument saw, and if it is falling then every other claim is being made
 * about a thinner and thinner slice while its own `n` goes on looking healthy.
 * `docs/ANALYTICS-PLAN.md` §1 puts coverage on the audit side for that reason,
 * and Phase C asks for this one in both places.
 *
 * Still one variable, two stretches of calendar — the same shape as
 * `compare.ts`, which is what keeps it inside the rule barring relationships
 * between two *variables*.
 *
 * ── Two refusals, both about the edges ──────────────────────────────────────
 *
 * 1. **A day before the record begins is not a day with nothing recorded.** It
 *    is a day before the instrument existed. Without this, every new user's
 *    first window compares a month of logging against a month of pre-history
 *    and reports a dramatic improvement, which is the single most flattering
 *    and least real number this file could produce.
 *
 * 2. **Today is not a silent day until it is over.** The same rule the habit
 *    roll-up holds (`./habits.ts`): a day you might still log tonight is not a
 *    day you did not log. Today counts once something is recorded in it.
 */

export interface CoverageInput {
  state: DailyStateCheckIn[];
  moods: MoodCheckIn[];
}

export interface CoverageWindow {
  from: ISODateString;
  to: ISODateString;
  /** Days actually in scope: after the record's start, and excluding a silent today. */
  days: number;
  /** Of those, days carrying at least one recorded moment. */
  logged: number;
  /** Longest consecutive stretch with nothing recorded. */
  longestSilence: number;
}

export interface CoverageTrend {
  current: CoverageWindow;
  /** Null when the record does not reach back a second window. */
  previous: CoverageWindow | null;
  /** The first day anything was ever recorded. Null on an empty dataset. */
  recordBegins: ISODateString | null;
}

/** Every day carrying at least one recorded moment, from either source. */
function loggedDays(input: CoverageInput): Set<ISODateString> {
  const days = new Set<ISODateString>();
  for (const entry of input.state) days.add(entry.eventDate);
  // Retired 1–5 check-ins still count here. The mood *series* excludes them
  // because they are a different instrument; coverage is about whether the
  // person showed up, and they did.
  for (const mood of input.moods) days.add(mood.date);
  return days;
}

function windowFor(
  logged: Set<ISODateString>,
  from: ISODateString,
  to: ISODateString,
  recordBegins: ISODateString | null,
  today: ISODateString,
): CoverageWindow {
  // Nothing recorded, ever. Not thirty silent days — thirty days before the
  // instrument existed, which is refusal 1 at its limit. Reading them as 0%
  // coverage would be the one case where this finding states a number about a
  // dataset that has not started.
  if (recordBegins === null) {
    return { from, to, days: 0, logged: 0, longestSilence: 0 };
  }
  const start = recordBegins > from ? recordBegins : from;
  // A day still in progress is not a silent day.
  const end = to === today && !logged.has(today) ? addDays(today, -1) : to;

  let days = 0;
  let count = 0;
  const silent: ISODateString[] = [];
  for (let date = start; date <= end; date = addDays(date, 1)) {
    days += 1;
    if (logged.has(date)) count += 1;
    else silent.push(date);
  }
  return { from: start, to: end, days, logged: count, longestSilence: longestRun(silent) };
}

export function buildCoverage(
  input: CoverageInput,
  windowDays: number,
  today: ISODateString = todayISO(),
): CoverageTrend {
  const logged = loggedDays(input);
  const recordBegins = [...logged].sort()[0] ?? null;

  const currentFrom = addDays(today, -(windowDays - 1));
  const previousTo = addDays(currentFrom, -1);
  const previousFrom = addDays(previousTo, -(windowDays - 1));

  const previous = windowFor(logged, previousFrom, previousTo, recordBegins, today);
  return {
    current: windowFor(logged, currentFrom, today, recordBegins, today),
    previous: previous.days > 0 ? previous : null,
    recordBegins,
  };
}

function rate(w: CoverageWindow): number {
  return w.days === 0 ? 0 : Math.round((w.logged / w.days) * 100);
}

/**
 * Coverage, stated against the window before it.
 *
 * Deliberately verdict-free, like the window comparison it is modelled on: a
 * direction and two counts, no colour for better or worse. A month with less in
 * it is a month with less in it — the app does not get to call that a lapse, and
 * the moment it does it starts changing what it is measuring.
 */
export function coverageFinding(trend: CoverageTrend, windowDays: number): Finding {
  const { current, previous } = trend;
  const n = Math.min(current.days, previous?.days ?? 0);

  return finding({
    id: 'coverage',
    title: 'How much of the window was recorded',
    n,
    gate: 'coverageCompare',
    unit: 'days on each side',
    gap: () => {
      if (!trend.recordBegins) return 'Nothing recorded yet, so there is no coverage to describe.';
      if (previous === null || previous.days < current.days) {
        const held = previous?.days ?? 0;
        return `The ${windowDays} days before this window hold ${held} day${held === 1 ? '' : 's'} of the record, which begins on ${trend.recordBegins} — a day before the record began is not a day with nothing recorded.`;
      }
      return 'Both windows need days in them before one can be stated against the other.';
    },
    // "Against", in both directions. A share that fell is not a failure and a
    // share that rose is not an achievement; they are both counts of days.
    statement: () =>
      `Something was recorded on ${current.logged} of ${current.days} days (${rate(current)}%), against ${previous!.logged} of ${previous!.days} (${rate(previous!)}%) in the ${windowDays} days before.`,
    detail: () =>
      current.longestSilence > 0
        ? `Longest stretch with nothing recorded: ${current.longestSilence} day${current.longestSilence === 1 ? '' : 's'}.`
        : 'No day in this window went unrecorded.',
  });
}
