import type { AppDay, DailyStateCheckIn, ISODateString, MoodCheckIn } from '@/types';

import { addDays, formatDate, todayISO } from '../date';
import { differenceInterval, rateEstimate } from './estimate';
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
 *
 * ── What a silent day was, and now is ───────────────────────────────────────
 *
 * A day with nothing in it used to be one thing. With `app_days` (migration
 * 0049) it is up to three, and the detail line says which:
 *
 *   • **closed** — the person looked at the day and recorded that there was
 *     nothing more to log. An answer, not a gap.
 *   • **not opened** — the app was never in the foreground. The rate below is
 *     still true and it is not about that day's behaviour.
 *   • neither — here, and said nothing.
 *
 * The two counts overlap (a day is closed the morning after, so a day can be
 * both) and are stated as separate facts rather than as a partition, which is
 * what they are.
 *
 * And the third refusal, which is the first one again: **a day before the open
 * log began is not a day the app was not opened.** `app_days` only fills
 * forward, so every day before it shipped has no row, and reading that as an
 * absence would announce that the app went unopened for the whole of the
 * dataset's history.
 */

export interface CoverageInput {
  state: DailyStateCheckIn[];
  moods: MoodCheckIn[];
  /** date → what the app knows about the day itself (migration 0049). */
  appDays?: Record<ISODateString, AppDay>;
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
  /** Of the unrecorded days, those closed as having nothing to log. */
  closed: number;
  /** Of the unrecorded days, those the app was never opened on — counted only
   *  from the day the open log itself begins. */
  notOpened: number;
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
  appDays: Record<ISODateString, AppDay>,
  openLogBegins: ISODateString | null,
): CoverageWindow {
  // Nothing recorded, ever. Not thirty silent days — thirty days before the
  // instrument existed, which is refusal 1 at its limit. Reading them as 0%
  // coverage would be the one case where this finding states a number about a
  // dataset that has not started.
  if (recordBegins === null) {
    return { from, to, days: 0, logged: 0, longestSilence: 0, closed: 0, notOpened: 0 };
  }
  const start = recordBegins > from ? recordBegins : from;
  // A day still in progress is not a silent day.
  const end = to === today && !logged.has(today) ? addDays(today, -1) : to;

  let days = 0;
  let count = 0;
  let closed = 0;
  let notOpened = 0;
  const silent: ISODateString[] = [];
  for (let date = start; date <= end; date = addDays(date, 1)) {
    days += 1;
    if (logged.has(date)) {
      count += 1;
      continue;
    }
    silent.push(date);
    const known = appDays[date];
    if (known?.closedAt) closed += 1;
    // A day before the open log began has no row, and no row is not an
    // absence — it is a day nothing was watching.
    if (openLogBegins !== null && date >= openLogBegins && !known?.firstOpenAt) notOpened += 1;
  }
  return {
    from: start,
    to: end,
    days,
    logged: count,
    longestSilence: longestRun(silent),
    closed,
    notOpened,
  };
}

export function buildCoverage(
  input: CoverageInput,
  windowDays: number,
  today: ISODateString = todayISO(),
): CoverageTrend {
  const logged = loggedDays(input);
  const recordBegins = [...logged].sort()[0] ?? null;
  const appDays = input.appDays ?? {};
  const openLogBegins = Object.keys(appDays).sort()[0] ?? null;

  const currentFrom = addDays(today, -(windowDays - 1));
  const previousTo = addDays(currentFrom, -1);
  const previousFrom = addDays(previousTo, -(windowDays - 1));

  const window = (from: ISODateString, to: ISODateString) =>
    windowFor(logged, from, to, recordBegins, today, appDays, openLogBegins);

  const previous = window(previousFrom, previousTo);
  return {
    current: window(currentFrom, today),
    previous: previous.days > 0 ? previous : null,
    recordBegins,
  };
}

/**
 * What the window control's "4 weeks" actually holds, in one line.
 *
 * Every count on the page is out of fewer days than the control's label more
 * often than not, and the reader is left to do the subtraction — usually
 * wrongly, reading the shortfall as missed days. Two things shorten a window
 * for everything on the page at once, so they are said here rather than in
 * every finding: a record that starts inside the window (thirteen weeks of a
 * five-week-old record is five weeks), and today, which is never a miss while
 * it is still going. What shortens one finding only — a habit younger than the
 * window — that finding says itself.
 */
export function windowCaption(
  trend: CoverageTrend,
  windowDays: number,
  today: ISODateString = todayISO(),
): string {
  const from = addDays(today, -(windowDays - 1));
  const range = `${formatDate(from)} – ${formatDate(today)}`;
  const still = 'Today is never a miss while it is still going.';
  if (trend.recordBegins === null) return `${range} · nothing recorded yet.`;
  if (trend.recordBegins > from) {
    const inView = trend.current.days;
    return `${range} · the record starts ${formatDate(trend.recordBegins)}, so ${dayWord(inView)} of it ${inView === 1 ? 'is' : 'are'} in view. ${still}`;
  }
  return `${range} · ${dayWord(windowDays)}. ${still}`;
}

/**
 * A difference between two proportions, in percentage points.
 *
 * Takes a proportion and never a percentage: the one function that accepted
 * both and guessed from the magnitude would have been right until the first
 * half-point difference. Points rather than percent because the difference
 * between two percentages is not itself a percentage.
 */
function signedPoints(difference: number): string {
  const rounded = Math.round(difference * 100);
  return `${rounded > 0 ? '+' : rounded < 0 ? '\u2212' : ''}${Math.abs(rounded)} points`;
}

function dayWord(n: number): string {
  return n === 1 ? '1 day' : `${n} days`;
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
    figure: () => `${rate(current)}%`,
    estimate: () => rateEstimate(current.logged, current.days),
    // "Against", in both directions. A share that fell is not a failure and a
    // share that rose is not an achievement; they are both counts of days.
    statement: () =>
      `Something was recorded on ${current.logged} of ${current.days} days (${rate(current)}%), against ${previous!.logged} of ${previous!.days} (${rate(previous!)}%) in the ${windowDays} days before.`,
    /**
     * The gap between the two windows, with its interval — which is the only
     * part of this card that answers "has anything actually changed".
     *
     * Two months of thirty days each put a difference of under about fifteen
     * points well inside the noise, and the card says so rather than leaving a
     * reader to treat 87% against 80% as a decline. The two windows are
     * adjacent stretches of one life rather than independent samples, so this
     * is a floor on the uncertainty and not the whole of it.
     */
    precision: () => {
      const d = differenceInterval(current.logged, current.days, previous!.logged, previous!.days);
      const change = current.logged / current.days - previous!.logged / previous!.days;
      const band = `${signedPoints(d.low)} to ${signedPoints(d.high)}`;
      if (d.low <= 0 && d.high >= 0) {
        return Math.round(change * 100) === 0
          ? `No change against the ${windowDays} days before — and two windows this size differ by ${band} anyway.`
          : `${signedPoints(change)} against the ${windowDays} days before — inside the ${band} two windows this size differ by anyway.`;
      }
      return `${signedPoints(change)} against the ${windowDays} days before — between ${band}, a gap two windows this size can tell from noise.`;
    },
    detail: () => {
      if (current.longestSilence === 0) return 'No day in this window went unrecorded.';
      const silent = current.days - current.logged;
      const parts = [`Longest stretch with nothing recorded: ${dayWord(current.longestSilence)}.`];
      // Only what is actually known. Before migration 0049 neither count
      // exists, and a zero would read as a finding rather than as silence.
      if (current.closed > 0) {
        parts.push(
          `Of the ${dayWord(silent)} with nothing recorded, ${current.closed} ${current.closed === 1 ? 'was' : 'were'} closed as having nothing to log.`,
        );
      }
      if (current.notOpened > 0) {
        parts.push(`The app was not opened on ${dayWord(current.notOpened)} of them.`);
      }
      return parts.join(' ');
    },
  });
}

// ── The record, day by day ───────────────────────────────────────────────────

/**
 * What each day of the window was, for drawing as a strip.
 *
 * The same classification the notebook uses (`analysis/missingness.py`), so
 * the screen and the analysis call a day the same thing:
 *
 * - `recorded` — a state or mood check-in;
 * - `closed` — nothing, and later recorded as having nothing to log;
 * - `absent` — nothing, and the app was not opened;
 * - `silent` — nothing, the app was opened, nothing said;
 * - `unknown` — nothing, before the open log began;
 * - `today` — not over yet, and not a silent day until it is.
 *
 * Days before the record begins are left out entirely rather than drawn as
 * blanks: a strip that opened with a month of grey before the first check-in
 * would be drawing the app's absence from the person's life as theirs.
 */
export type RecordDayKind = 'recorded' | 'closed' | 'absent' | 'silent' | 'unknown' | 'today';

export function buildRecordDays(
  input: CoverageInput,
  windowDays: number,
  today: ISODateString = todayISO(),
): { date: ISODateString; kind: RecordDayKind }[] {
  const logged = loggedDays(input);
  const recordBegins = [...logged].sort()[0];
  if (!recordBegins) return [];
  const appDays = input.appDays ?? {};
  const openLogBegins = Object.keys(appDays).sort()[0] ?? null;
  const from = addDays(today, -(windowDays - 1));
  const start = recordBegins > from ? recordBegins : from;

  const days: { date: ISODateString; kind: RecordDayKind }[] = [];
  for (let date = start; date <= today; date = addDays(date, 1)) {
    const known = appDays[date];
    const kind: RecordDayKind = logged.has(date)
      ? 'recorded'
      : known?.closedAt
        ? 'closed'
        : date === today
          ? 'today'
          : openLogBegins === null || date < openLogBegins
            ? 'unknown'
            : known?.firstOpenAt
              ? 'silent'
              : 'absent';
    days.push({ date, kind });
  }
  return days;
}
