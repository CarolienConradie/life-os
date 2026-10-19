import type { Habit, HabitSkip, HabitSkipReason, ISODateString } from '@/types';

import { addDays, formatDate, todayISO } from '../date';
import { habitStart } from '../habitLife';
import { pausedDaysBetween } from '../habitPause';
import { habitAsOf, scheduleChangesWithin } from '../habitSchedule';
import {
  completionsBetween,
  completionsOn,
  type HabitSpan,
  isHabitDueOn,
  isSpanCadence,
  spanOf,
} from '../streak';
import {
  effectiveNOfSequence,
  expectedLongestRun,
  medianInterval,
  percentRange,
  rateEstimate,
  separated,
  wilson,
} from './estimate';
import { EVIDENCE_GATES, type Finding, finding } from './gate';

/**
 * What habits actually did, period by period.
 *
 * One variable per habit — a rate — per `docs/ANALYTICS-PLAN.md`. Nothing here
 * relates a habit to mood, sleep or anything else, and nothing recommends,
 * scores or targets.
 *
 * ── The rule this module exists to state ────────────────────────────────────
 *
 * **An occurrence that came round and was not logged is a miss.** Not a hole in
 * the dataset to be stepped around: the habit was due, nothing was recorded,
 * and the honest denominator includes it. That is why adherence is counted in
 * occurrences the habit's own cadence called for rather than in days that
 * happen to carry a row.
 *
 * Which makes three refusals matter more than the rate itself, because once
 * silence counts against you, the edges of the window decide the number:
 *
 * 1. **Nothing before the habit existed is counted.** A habit created on Friday
 *    has one scheduled day in a 30-day window, not thirty — otherwise every new
 *    habit opens its life with four weeks of manufactured misses. (The routine
 *    roll-up has always done this; the habit one did not, and a week-old habit
 *    read as 3%.)
 *
 * 2. **A period still in progress is not a miss.** A habit due today, at ten in
 *    the morning, has not been missed; it has not happened yet. Today counts
 *    once it is *decided* — the target met, or a skip recorded — and until then
 *    it is out of both halves of the rate. Without this the number falls every
 *    midnight and climbs back as the day is lived, which is movement in the
 *    instrument rather than in the habit.
 *
 * 3. **A period is the habit's own, not the calendar's.** A 3×-per-week habit
 *    is not due seven days a week, and counting it that way reported a week
 *    where every planned session happened as 43%. Its period is the week, and
 *    the window holds whole weeks only — a leading half-week would charge it
 *    for sessions its window never contained. The same for a month, or a
 *    stretch of N days: a 30-day window may hold no whole month at all, and
 *    then there is nothing to say yet.
 */

/** Why a planned occurrence did not happen. */
export type HabitMiss =
  /** A skip the user recorded and excused — the streak flows through. */
  | 'excused'
  /** A skip the user recorded and owned. */
  | 'owned'
  /** Due, nothing recorded either way. The common case, and a miss. */
  | 'unrecorded';

/**
 * One period of one habit: a day for a day-by-day cadence, its span — a
 * Mon–Sun week, a month, a stretch of N days — for a span one.
 */
export interface HabitPeriod {
  /** The day, or the first day of the span. */
  start: ISODateString;
  /** The same day, or the last day of the span. */
  end: ISODateString;
  /** Completions the habit's cadence called for here. */
  planned: number;
  /** Completions logged, credited no further than `planned`. */
  credited: number;
  /** Set only when `credited < planned`. */
  miss?: HabitMiss;
}

export interface HabitRollUp {
  habit: Habit;
  /** Decided periods only, oldest first. */
  periods: HabitPeriod[];
  /** Occurrences the cadence called for across them. */
  planned: number;
  credited: number;
  /** Occurrences lost, split by what was recorded against the period. */
  excused: number;
  owned: number;
  unrecorded: number;
  /** True when the window opens on the habit's creation rather than its start. */
  bornInsideWindow: boolean;
}

/** The grain a habit is counted in: its span, or the day. */
function isSpan(habit: Habit): boolean {
  return isSpanCadence(habit.cadence);
}

function plannedPer(habit: Habit): number {
  return Math.max(1, habit.targetPerPeriod);
}

/** The last skip recorded inside a date range, if any. For a weekly habit a
 *  skip marks the week it falls in: there is no finer record of which of that
 *  week's sessions it stood for. */
function skipIn(habit: Habit, from: ISODateString, to: ISODateString): HabitSkip | undefined {
  let latest: HabitSkip | undefined;
  for (const skip of habit.skips ?? []) {
    if (skip.date < from || skip.date > to) continue;
    if (!latest || skip.date > latest.date) latest = skip;
  }
  return latest;
}

function missFor(skip: HabitSkip | undefined): HabitMiss {
  if (!skip) return 'unrecorded';
  return skip.keepStreak ? 'excused' : 'owned';
}

/**
 * Every decided period of one habit inside the window.
 *
 * A period is dropped in exactly two cases, and both are refusals rather than
 * omissions: it predates the habit, or it is still in progress (see the module
 * note). Everything else is counted, logged or not.
 */
export function buildHabitPeriods(
  habit: Habit,
  windowDays: number,
  today: ISODateString = todayISO(),
): HabitPeriod[] {
  const from = addDays(today, -(windowDays - 1));
  const born = habitStart(habit);
  const start = from > born ? from : born;
  if (start > today) return [];
  return isSpan(habit) ? spanPeriods(habit, start, today) : dailyPeriods(habit, start, today);
}

function dailyPeriods(habit: Habit, start: ISODateString, today: ISODateString): HabitPeriod[] {
  const periods: HabitPeriod[] = [];
  for (let date = start; date <= today; date = addDays(date, 1)) {
    if (!isHabitDueOn(habit, date)) continue;
    // The target the day had: an edit to it reads from the edit on.
    const planned = plannedPer(habitAsOf(habit, date));
    const credited = Math.min(completionsOn(habit, date), planned);
    const skip = skipIn(habit, date, date);
    // Today is only a miss once the day has said so.
    if (date === today && credited < planned && !skip) continue;
    periods.push({
      start: date,
      end: date,
      planned,
      credited,
      ...(credited < planned && { miss: missFor(skip) }),
    });
  }
  return periods;
}

/**
 * Whole spans only — whole Mon–Sun weeks, whole months, whole stretches.
 *
 * A span part-way inside the window is dropped at the front and, unless it is
 * already decided, at the back: charging a habit for three sessions in a window
 * that only contains two of its days is the same manufactured miss that
 * counting days before its creation was.
 *
 * The spans are laid out in the habit's current kind (`habitSchedule.ts` says
 * why); the target each one owed is the one in force when it began.
 */
function spanPeriods(habit: Habit, start: ISODateString, today: ISODateString): HabitPeriod[] {
  const shape = { ...habit, scheduleLog: undefined };
  const periods: HabitPeriod[] = [];
  let span: HabitSpan | null = spanOf(shape, start);
  for (let i = 0; span && span.start <= today && i < 2000; i += 1) {
    const { start: first, end: last } = span;
    span = spanOf(shape, addDays(last, 1));
    if (first < start) continue;
    const planned = plannedPer(habitAsOf(habit, first));
    // A span with any paused day in it was not a span the target applied to;
    // nor was one running past a challenge's last day.
    if (pausedDaysBetween(habit, first, last) > 0) continue;
    if (habit.endDate && last > habit.endDate) continue;
    const credited = Math.min(completionsBetween(habit, first, last), planned);
    const skip = skipIn(habit, first, last);
    // Still running — today included, its last day not over — and not
    // decided: pending, as an unlogged today is for a daily habit.
    if (last >= today && credited < planned && !skip) continue;
    periods.push({
      start: first,
      end: last,
      planned,
      credited,
      ...(credited < planned && { miss: missFor(skip) }),
    });
  }
  return periods;
}

export function buildHabitRollUp(
  habit: Habit,
  windowDays: number,
  today: ISODateString = todayISO(),
): HabitRollUp {
  const periods = buildHabitPeriods(habit, windowDays, today);
  const lost = (miss: HabitMiss) =>
    periods.reduce((sum, p) => (p.miss === miss ? sum + (p.planned - p.credited) : sum), 0);

  return {
    habit,
    periods,
    planned: periods.reduce((sum, p) => sum + p.planned, 0),
    credited: periods.reduce((sum, p) => sum + p.credited, 0),
    excused: lost('excused'),
    owned: lost('owned'),
    unrecorded: lost('unrecorded'),
    bornInsideWindow: habitStart(habit) > addDays(today, -(windowDays - 1)),
  };
}

/**
 * Every habit with something scheduled in the window, in the order the store
 * holds them: oldest first.
 *
 * This used to stop at the five most-scheduled, from when each habit was a
 * card of sentences and twenty of them were a page to scroll past. A habit is
 * one row of a plot now, and the cut only ever hid the habits scheduled least
 * — a weekly habit could never make the list beside five daily ones — while
 * saying nothing about it. Nor are they ranked: oldest first is an order that
 * does not move when a rate does, and the one the time-of-day plot under it
 * uses, so a habit sits on the same line in both.
 */
export function rankedHabits(
  habits: Habit[],
  windowDays: number,
  today: ISODateString = todayISO(),
): HabitRollUp[] {
  return habits
    .filter((h) => !h.archived && h.kind !== 'quit')
    .map((habit) => buildHabitRollUp(habit, windowDays, today))
    .filter((r) => r.planned > 0);
}

/**
 * Span habits the window holds no whole span of — one counted per month, in a
 * four-week window — so it has no rate here and no row on the plot. Named
 * beside the plot rather than dropped from it in silence.
 */
export function habitsWithoutWholeSpan(
  habits: Habit[],
  windowDays: number,
  today: ISODateString = todayISO(),
): Habit[] {
  return habits.filter(
    (h) =>
      !h.archived &&
      h.kind !== 'quit' &&
      isSpan(h) &&
      habitStart(h) <= today &&
      buildHabitPeriods(h, windowDays, today).length === 0,
  );
}

/**
 * Per-habit adherence: logged, out of what the cadence called for.
 *
 * The detail line is the point of this finding as much as the rate is. A rate
 * says how much was missed; the split says what the misses were *made of*, and
 * the largest category is almost always the silent one — due, and nothing
 * recorded either way. Folding that into the excused and owned skips, or
 * leaving it out as the old wording did, made a habit nobody has thought about
 * for a fortnight indistinguishable from one deliberately set aside twice.
 */
export function buildHabitFindings(
  habits: Habit[],
  windowDays: number,
  today: ISODateString = todayISO(),
): Finding[] {
  return rankedHabits(habits, windowDays, today).map((row) => {
    const unit = unitWord(row.habit);
    const counted = plannedPer(row.habit) > 1 ? 'planned times' : unit;
    const pct = Math.round((row.credited / row.planned) * 100);
    const missed = row.planned - row.credited;

    return finding({
      id: `habit-adherence-${row.habit.id}`,
      title: row.habit.name,
      // Evidence is counted in the habit's own periods, not in the times
      // inside them: eight glasses on one day are one day's behaviour, and a
      // multi-count habit counted by the glass cleared its gate in two days.
      n: row.periods.length,
      gate: 'habitAdherence',
      unit,
      statement: () =>
        `${loggedWord(row.habit)} ${row.credited} of ${row.planned} ${counted} (${pct}%).`,
      precision: () => precisionFor(row),
      figure: () => `${pct}%`,
      estimate: () => rateEstimate(row.credited, row.planned, effectiveN(row)),
      detail: () =>
        (plannedPer(row.habit) > 1
          ? [countShape(row), shortSkips(row), runShape(row), lapseWeekday(row)]
          : [missSplit(row, missed), runShape(row), lapseWeekday(row)]
        )
          .concat(row.bornInsideWindow ? [youngerThanWindow(row, windowDays, today)] : [])
          .concat(pausedNote(row.habit, windowDays, today))
          .concat(scheduleNote(row.habit, windowDays, today))
          .filter(Boolean)
          .join(' '),
      // What the window is made of, when it is shorter than it looks. Almost
      // always what a young habit's wait is actually made of, and "needs 4
      // more" otherwise invites the wrong conclusion that the app is not
      // seeing the logging.
      ...(row.bornInsideWindow && {
        gap: () => youngerThanWindow(row, windowDays, today),
      }),
    });
  });
}

/**
 * How far the rate could move, and why it is not pinned down harder.
 *
 * Two corrections, and the second is the one nobody expects. The interval is a
 * Wilson one, which behaves at the edges where this app lives — a habit done
 * every scheduled day for three weeks is not a habit with a 100% rate and no
 * uncertainty. And it is computed on the *effective* number of observations:
 * doing a habit yesterday makes doing it today more likely, so a month of
 * consecutive days carries less information than a month of unrelated ones, and
 * an interval that ignores that is too narrow by a factor nobody can eyeball.
 *
 * The carry-over is only mentioned when it actually costs something. On a habit
 * whose days are near-independent the sentence would be a statistics lesson
 * attached to a number it did not change.
 */
/**
 * How many independent observations a habit's record is worth, in the units of
 * its rate (planned times).
 *
 * Two corrections, applied in turn.
 *
 * **Times inside one period go together.** For a habit done once a period this
 * is moot. For one done eight times a day it is most of the story: a day with
 * all eight glasses and a day with none are two days, not sixteen independent
 * coin flips, and treating them as sixteen drew a range a third as wide as the
 * record supports. How much they go together is read from the record itself —
 * the spread of the per-period shares against what independent times would
 * give (the quasi-binomial dispersion) — and bounded both ways: never more
 * than the planned times, never fewer than the periods. A record that is all
 * or nothing, every period full or empty, is worth its periods and no more.
 *
 * **One period follows another.** Lag-one carry-over between consecutive
 * periods of the habit's own schedule — neighbouring weeks for a weekly habit,
 * Monday then Wednesday for a Monday–Wednesday–Friday one. Pairing on calendar
 * days instead found no neighbours at all for either and quietly skipped the
 * correction.
 */
function effectiveN(row: HabitRollUp): number {
  if (row.periods.length === 0) return 0;
  const shares = row.periods.map((p) => p.credited / p.planned);
  const perPeriod = plannedPer(row.habit);
  let units = row.planned;
  if (perPeriod > 1) {
    const rate = row.credited / row.planned;
    const independent = (rate * (1 - rate)) / perPeriod;
    const spread =
      shares.length > 1
        ? shares.reduce((sum, v) => sum + (v - rate) ** 2, 0) / (shares.length - 1)
        : 0;
    // All full or all empty leaves nothing to read the dispersion from, and
    // the cautious reading is the period as the unit.
    const dispersion =
      independent > 0 ? Math.min(perPeriod, Math.max(1, spread / independent)) : perPeriod;
    units = row.planned / dispersion;
  }
  return effectiveNOfSequence(shares, units);
}

function precisionFor(row: HabitRollUp): string {
  const nEff = effectiveN(row);
  const scaled = Math.round((row.credited / row.planned) * nEff);
  const band = percentRange(wilson(scaled, nEff));
  const rounded = Math.round(nEff);

  const carryOver =
    nEff >= row.planned * 0.9
      ? ''
      : plannedPer(row.habit) > 1
        ? ` These ${row.planned} planned times are worth about ${rounded} independent ones, because times ${isSpan(row.habit) ? `in the same ${periodNoun(row.habit)}` : 'on the same day'} go together.`
        : ` These ${periodNouns(row.habit)} carry about ${worth(row.habit, rounded)} worth of independent evidence, because the logged ${periodNouns(row.habit)} cluster rather than falling where they like.`;
  return `Consistent with a rate anywhere from ${band}.${carryOver}`;
}

/**
 * How the days fell: the longest run kept, and the longest gap.
 *
 * ── Why a longest run is never printed on its own ───────────────────────────
 *
 * A maximum grows with the window. Watch a habit for thirteen weeks instead of
 * four and its best run gets longer at exactly the same daily rate, because
 * there were more chances for one — so "longest run: 9 days" compares the
 * length of the observation as much as the strength of the habit, and two
 * habits' longest runs are not comparable at all unless they are the same age.
 *
 * So the run is stated against `expectedLongestRun`: what this habit's *own*
 * rate would have produced by chance in a window this size. A nine-day run at
 * 85% is what nine days at 85% looks like; a nine-day run at 40% is a fortnight
 * that actually went differently.
 *
 * ── Why there is no leaderboard ─────────────────────────────────────────────
 *
 * Ranking habits by their longest streak is the one thing this is deliberately
 * not. `LoggingCalendarCard` already states the position: a streak of
 * *recording* is honest, and a streak of *doing* invites gaming the thing being
 * measured. A number stated inside one habit's own card describes it; the same
 * number in a ranked list across habits becomes a score to defend, which is the
 * target §3 rule 3 bans — arriving as a chart rather than as a sentence.
 */
function runShape(row: HabitRollUp): string {
  const kept = longestStretch(row.periods, (p) => p.credited >= p.planned);
  // A gap is a stretch with nothing in it. A day with six of eight glasses is
  // short of the target but not empty, and is counted in the shape instead.
  const missed = longestStretch(row.periods, (p) => p.credited === 0);
  if (kept === 0) return '';

  const full = row.periods.filter((p) => p.credited >= p.planned).length;
  const chance = expectedLongestRun(row.periods.length, full / row.periods.length);
  // Only remarked on when the run is clearly longer than the rate alone
  // explains. "About what chance would give" is the usual case and saying so
  // every time would bury the one time it is not.
  const notable =
    kept >= chance + 2
      ? ` — longer than the ${periodWord(row.habit, Math.round(chance))} this habit's own rate would usually throw up`
      : '';
  // A gap of nothing is not a gap, and "longest gap: 0 days" is a sentence
  // about something that did not happen.
  const gap = missed > 0 ? ` Longest gap: ${periodWord(row.habit, missed)}.` : '';
  return `Longest run kept: ${periodWord(row.habit, kept)}${notable}.${gap}`;
}

/**
 * The longest stretch of consecutive periods that pass `test`.
 *
 * Over the habit's own schedule, not the calendar: a weekly habit kept twelve
 * weeks running, or a Monday–Wednesday–Friday one kept on every one of them,
 * has a run of twelve. Counted in calendar days, both read "1 day" — their
 * periods are never on neighbouring dates.
 */
function longestStretch(periods: HabitPeriod[], test: (p: HabitPeriod) => boolean): number {
  let longest = 0;
  let run = 0;
  for (const p of periods) {
    run = test(p) ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}

/**
 * What a habit counted several times a period did with each period: reached,
 * part-way, or nothing. The rate alone cannot tell not doing a habit from not
 * finishing it — 75% of glasses is six every day, or eight on three days in
 * four and none on the fourth.
 */
function countShape(row: HabitRollUp): string {
  const target = plannedPer(row.habit);
  const full = row.periods.filter((p) => p.credited >= p.planned).length;
  const none = row.periods.filter((p) => p.credited === 0).length;
  const part = row.periods.length - full - none;
  const on = isSpan(row.habit) ? 'in' : 'on';
  const what = row.habit.unit ? `${target} ${row.habit.unit}` : `${target}`;
  const parts = [`all ${what} ${on} ${full}`];
  if (part > 0) parts.push(`some ${on} ${part}`);
  if (none > 0) parts.push(`none ${on} ${none}`);
  return `Of ${periodWord(row.habit, row.periods.length)}: ${parts.join(', ')}.`;
}

/** Recorded skips among the periods that fell short, when there are any. A
 *  short period with no skip is already in the shape above. */
function shortSkips(row: HabitRollUp): string | null {
  const short = row.periods.filter((p) => p.credited < p.planned);
  const excused = short.filter((p) => p.miss === 'excused').length;
  const owned = short.filter((p) => p.miss === 'owned').length;
  if (excused + owned === 0) return null;
  const parts: string[] = [];
  if (excused > 0) parts.push(`${excused} set aside as excused`);
  if (owned > 0) parts.push(`${owned} owned as missed`);
  return `Of the ${periodWord(row.habit, short.length)} short, ${parts.join(' and ')}.`;
}

const WEEKDAY_NAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * The weekday a habit is most often missed on — named only when it stands clear.
 *
 * The same discipline as the weekday profile, for the same reason: the weekday
 * with the highest miss rate is the largest of up to seven noisy proportions,
 * and the largest of seven noisy proportions is high partly because it is
 * noisy. So every weekday the habit is scheduled on needs six occurrences
 * (`weekdayClaim` — about six weeks of a daily habit, so in practice this
 * speaks in the thirteen-week window), and the winner's Wilson interval must
 * not overlap the runner-up's.
 *
 * No effective-sample correction: occurrences of one weekday are a week apart,
 * and the carry-over that thins a daily series is between neighbouring days.
 *
 * Usually returns null, which is the honest answer — most habits are not
 * missed on any particular day, and a sentence naming one anyway would be the
 * app finding a pattern because it went looking.
 */
function lapseWeekday(row: HabitRollUp): string | null {
  if (isSpan(row.habit)) return null;
  const byWeekday = new Map<number, { n: number; missed: number }>();
  for (const p of row.periods) {
    const weekday = new Date(`${p.start}T00:00:00`).getDay();
    const cur = byWeekday.get(weekday) ?? { n: 0, missed: 0 };
    byWeekday.set(weekday, { n: cur.n + 1, missed: cur.missed + (p.credited < p.planned ? 1 : 0) });
  }
  const weekdays = [...byWeekday.entries()];
  if (weekdays.length < 2) return null;
  if (weekdays.some(([, w]) => w.n < EVIDENCE_GATES.weekdayClaim)) return null;

  const ranked = weekdays
    .map(([weekday, w]) => ({ weekday, ...w, interval: wilson(w.missed, w.n) }))
    .sort((a, b) => b.missed / b.n - a.missed / a.n);
  const [top, next] = ranked;
  if (!top || !next || top.missed === 0) return null;
  if (!separated(top.interval, next.interval)) return null;
  return `Missed most on ${WEEKDAY_NAME[top.weekday]}s (${top.missed} of ${top.n}), clear of every other weekday.`;
}

/** What `n` counts, in words — the habit's own grain, not the calendar's. */
function unitWord(habit: Habit): string {
  return isSpan(habit) ? `scheduled ${periodNouns(habit)}` : 'scheduled days';
}

/** One of the habit's periods: a day, a week, or — on a schedule that skips
 *  days — a scheduled day, since a run of those is not a run of days. */
function periodNoun(habit: Habit): string {
  if (habit.cadence === 'weekly') return 'week';
  if (habit.cadence === 'perMonth') return 'month';
  // The length is in the habit's own label; "1 10-day stretch" read as a typo.
  if (habit.cadence === 'perDays') return 'stretch';
  return habit.cadence === 'daily' ? 'day' : 'scheduled day';
}

/** "1 week", "12 scheduled days". */
/** "weeks", "scheduled days", "stretches". */
function periodNouns(habit: Habit): string {
  const noun = periodNoun(habit);
  return noun === 'stretch' ? 'stretches' : `${noun}s`;
}

function periodWord(habit: Habit, n: number): string {
  return `${n} ${n === 1 ? periodNoun(habit) : periodNouns(habit)}`;
}

/** "12 days'", "1 day's" — for "… worth of evidence". */
function worth(habit: Habit, n: number): string {
  return n === 1 ? `${periodWord(habit, 1)}'s` : `${periodWord(habit, n)}'`;
}

/** The verb that fits the grain: logged *on* a day, *in* a week, and neither
 *  when what is being counted is the sessions themselves. */
function loggedWord(habit: Habit): string {
  if (plannedPer(habit) > 1) return 'Logged';
  return isSpan(habit) ? 'Logged in' : 'Logged on';
}

/**
 * The misses, split by what was recorded against them.
 *
 * Silent first, deliberately: it is both the largest category and the one the
 * old wording left out.
 */
function missSplit(row: HabitRollUp, missed: number): string {
  if (missed === 0) return 'Nothing came round unlogged in this window.';
  const parts: string[] = [];
  if (row.unrecorded > 0) parts.push(`${row.unrecorded} with nothing recorded`);
  if (row.excused > 0) parts.push(`${row.excused} set aside as excused`);
  if (row.owned > 0) parts.push(`${row.owned} owned as missed`);
  return `${missed} missed: ${parts.join(', ')}.`;
}

/** A schedule edited inside the window: each day was counted by the schedule
 *  it had, and the reader should know the window holds two. */
function scheduleNote(habit: Habit, windowDays: number, today: ISODateString): string[] {
  const changes = scheduleChangesWithin(habit, addDays(today, -(windowDays - 1)), today);
  if (changes.length === 0) return [];
  const last = changes[changes.length - 1]!;
  return [
    `The schedule changed on ${formatDate(last)}; days before it are counted by the schedule they had.`,
  ];
}

/** Paused days are left out of the rate, and said — so "of 20" in a four-week
 *  window reads as a holiday, not as eight missing days. */
function pausedNote(habit: Habit, windowDays: number, today: ISODateString): string[] {
  const n = pausedDaysBetween(habit, addDays(today, -(windowDays - 1)), today);
  return n > 0 ? [`Paused for ${dayWord(n)} in this window; those days are left out.`] : [];
}

/** Why a habit younger than the window counts fewer days than the window has —
 *  said while it waits and, once it is stated, in its detail, since "of 12" in
 *  a four-week window otherwise reads as sixteen missing days. */
function youngerThanWindow(row: HabitRollUp, windowDays: number, today: ISODateString): string {
  return `The habit is ${dayWord(ageInDays(row.habit, today))} old, so this window holds ${row.periods.length} ${unitWord(row.habit)} rather than a full ${windowDays} days.`;
}

function ageInDays(habit: Habit, today: ISODateString): number {
  const born = new Date(`${habitStart(habit)}T00:00:00`).getTime();
  const now = new Date(`${today}T00:00:00`).getTime();
  return Math.max(0, Math.round((now - born) / 86400000));
}

function dayWord(n: number): string {
  return n === 1 ? '1 day' : `${n} days`;
}

// ── Why skips happened ───────────────────────────────────────────────────────

/** A skip reason as it reads inside a sentence — shared with routines'. */
export const REASON_WORD: Record<HabitSkipReason, string> = {
  ill: 'ill',
  travelling: 'travelling',
  no_time: 'no time',
  forgot: 'forgot',
  chose_not_to: 'chose not to',
  other: 'other',
};

/**
 * The reasons given for recorded skips, across every habit, as counts.
 *
 * ── The selection problem, which is the whole caveat ────────────────────────
 *
 * A reason exists only on a skip someone *recorded*, and recorded skips are not
 * a random sample of missed days. The silent misses — due, nothing logged
 * either way, usually the largest category (see `missSplit`) — carry no reason
 * at all, and there is every reason to think they are disproportionately
 * "forgot". So a tally that reads "mostly no time" describes the skips people
 * stopped to explain, not the days they missed. The finding says so in its own
 * detail line rather than leaving it to a footnote.
 *
 * Counts, never a rate and never a winner: the list is sorted, and the app does
 * not say which reason "usually" applies. A most-common category out of a
 * handful is the mode-from-few problem the stopping-point gate exists for, and a
 * self-reported cause is an attribution, not an observation — "recorded as
 * forgot", not "forgot".
 *
 * A skip from before reasons existed has none, which is not `other`.
 */
export function skipReasonFinding(
  habits: Habit[],
  windowDays: number,
  today: ISODateString = todayISO(),
): Finding {
  const from = addDays(today, -(windowDays - 1));
  const skips = habits
    .filter((h) => !h.archived && h.kind !== 'quit')
    .flatMap((h) => h.skips ?? [])
    .filter((s) => s.date >= from && s.date <= today);
  const withReason = skips.filter((s): s is HabitSkip & { reason: HabitSkipReason } => !!s.reason);
  const counts = new Map<HabitSkipReason, number>();
  for (const s of withReason) counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const unexplained = skips.length - withReason.length;

  return finding({
    id: 'skip-reasons',
    title: 'Why habits were skipped',
    n: withReason.length,
    // One recorded reason is one recorded reason. Nothing is being estimated.
    gate: 1,
    unit: 'skips with a reason',
    gap: () =>
      skips.length > 0
        ? `${skips.length} skip${skips.length === 1 ? ' was' : 's were'} recorded in this window without a reason.`
        : 'No skips were recorded in this window.',
    figure: () => `${withReason.length}`,
    statement: () =>
      `Of ${withReason.length} skip${withReason.length === 1 ? '' : 's'} recorded with a reason: ${ranked
        .map(([reason, count]) => `${count} ${REASON_WORD[reason]}`)
        .join(', ')}.`,
    detail: () =>
      `${unexplained > 0 ? `${unexplained} more gave no reason. ` : ''}These describe the skips that were recorded; missed days with nothing logged carry no reason, so the mix of missed days as a whole may look quite different.`,
  });
}

// ── When habits get done ─────────────────────────────────────────────────────

/** The clock axis a habit's time is drawn on, widened if the data needs it. */
const DAY_START = 5 * 60;
const DAY_END = 23 * 60;

/** Minutes past local midnight for an instant. */
function minutesOfDay(iso: string): number {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
}

function clock(minutes: number): string {
  const m = Math.round(minutes);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** 'HH:mm' → minutes past midnight, or undefined for anything unparseable. */
function minutesOf(hhmm: string | undefined): number | undefined {
  const m = hhmm ? /^(\d{1,2}):(\d{2})$/.exec(hhmm) : null;
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : undefined;
}

export interface HabitTime {
  habit: Habit;
  /** Minutes past midnight of the first timed completion, one per day. */
  times: number[];
  /** Completions in the window with no time, from the day timing began — so
   *  ticked on a later day, not merely older than the clock. */
  untimed: number;
  /** The reminder, in minutes past midnight, when one is set. */
  reminder?: number;
}

/**
 * When each habit actually gets done.
 *
 * ── What a time is, and what it is not ──────────────────────────────────────
 *
 * One time per day: the first completion's. A habit done eight times a day
 * would otherwise put eight points into one median, and the claim is about the
 * day, not the glass of water.
 *
 * Only completions ticked *on the day they are for* carry a time
 * (`completionLog.ts`): ticking Tuesday's habit on Thursday is a real
 * completion, but Thursday evening says nothing about when Tuesday's happened.
 * Those are left out and counted, never placed at a plausible hour — and the
 * count matters, because a habit mostly ticked after the fact has a "usual
 * time" built from its few same-day days, which may not be its usual days.
 */
export function buildHabitTimes(
  habits: Habit[],
  windowDays: number,
  today: ISODateString = todayISO(),
): HabitTime[] {
  const from = addDays(today, -(windowDays - 1));
  // Completion timing began on one day for the whole account (migration
  // 0043). Before it, *every* completion is untimed — not ticked late, just
  // older than the clock — so an untimed completion only means "back-dated"
  // from that day on. Counting the earlier ones would call months of ordinary
  // ticks after-the-fact.
  const timingBegins =
    habits.flatMap((h) => (h.completionLog ?? []).map((e) => e.date)).sort()[0] ?? null;
  if (timingBegins === null) return [];
  return habits
    .filter((h) => !h.archived && h.kind !== 'quit')
    .map((habit) => {
      const firstByDay = new Map<ISODateString, number>();
      for (const entry of habit.completionLog ?? []) {
        if (entry.date < from || entry.date > today) continue;
        const minutes = minutesOfDay(entry.at);
        const current = firstByDay.get(entry.date);
        if (current === undefined || minutes < current) firstByDay.set(entry.date, minutes);
      }
      const completedDays = new Set(
        habit.completedDates.filter((d) => d >= from && d <= today && d >= timingBegins),
      );
      const reminder = habit.reminderEnabled ? minutesOf(habit.reminderTime) : undefined;
      return {
        habit,
        times: [...firstByDay.values()],
        untimed: [...completedDays].filter((d) => !firstByDay.has(d)).length,
        ...(reminder !== undefined && { reminder }),
      };
    })
    .filter((t) => t.times.length + t.untimed > 0);
}

/**
 * A habit's usual time as a finding: the median first completion, with its
 * distribution-free interval, against the reminder when there is one.
 *
 * A median, not a mean: one late-night catch-up would drag a mean into a time
 * the habit is never done at.
 */
export function buildHabitTimeFindings(
  habits: Habit[],
  windowDays: number,
  today: ISODateString = todayISO(),
): (Finding & { reminder?: number })[] {
  return buildHabitTimes(habits, windowDays, today).map((t) => {
    const sorted = [...t.times].sort((a, b) => a - b);
    const m = median(t.times);
    const band = medianInterval(t.times);
    const q1 = sorted[Math.floor((sorted.length - 1) / 4)] ?? m;
    const q3 = sorted[Math.ceil(((sorted.length - 1) * 3) / 4)] ?? m;
    const f = finding({
      id: `habit-time-${t.habit.id}`,
      title: t.habit.name,
      n: t.times.length,
      gate: 'completionTime',
      unit: 'days with a timed completion',
      gap: () =>
        t.untimed > 0
          ? `${t.untimed} completion${t.untimed === 1 ? ' was' : 's were'} ticked on a later day and ${t.untimed === 1 ? 'carries' : 'carry'} no time.`
          : 'Only completions ticked on the day they are for carry a time.',
      statement: () => `Usually logged around ${clock(m)}.`,
      figure: () => clock(m),
      precision: () =>
        band
          ? `Consistent with a usual time anywhere from ${clock(band.low)} to ${clock(band.high)}.`
          : `From ${t.times.length} timed days.`,
      detail: () =>
        [
          `The middle half of days fell between ${clock(q1)} and ${clock(q3)}; earliest ${clock(sorted[0]!)}, latest ${clock(sorted[sorted.length - 1]!)}.`,
          t.reminder !== undefined ? `Reminder set for ${clock(t.reminder)}.` : '',
          t.untimed > 0
            ? `${t.untimed} ticked on a later day ${t.untimed === 1 ? 'is' : 'are'} not counted.`
            : '',
        ]
          .filter(Boolean)
          .join(' '),
      estimate: () => {
        const low = band?.low ?? m;
        const high = band?.high ?? m;
        return {
          value: m,
          low,
          high,
          min: Math.min(DAY_START, low),
          max: Math.max(DAY_END, high),
          unit: 'clock' as const,
        };
      },
    });
    return { ...f, ...(t.reminder !== undefined && { reminder: t.reminder }) };
  });
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}
