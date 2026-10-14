import { Habit, HabitCadence, ISODateString } from '@/types';

import { addDays, daysBetween, todayISO } from './date';
import { habitStart } from './habitLife';
import { isPausedOn } from './habitPause';
import { habitAsOf } from './habitSchedule';

/**
 * Habit completion engine.
 *
 * `habit.completedDates` is a multiset of ISO dates (one entry per logged
 * completion). All progress and streak logic derives from it, parameterised by
 * the habit's cadence and `targetPerPeriod`:
 *
 *   • a day-by-day habit's "period" is a due day; it's complete when the day
 *     has `targetPerPeriod` completions.
 *   • a span habit's period is its span — a Mon–Sun week, a calendar month, or
 *     a stretch of N days — complete when the span has `targetPerPeriod`
 *     completions, on whichever of its days.
 */

/** Monday-start week beginning for a date. */
export function weekStartISO(date: ISODateString): ISODateString {
  const day = new Date(`${date}T00:00:00`).getDay(); // 0=Sun..6=Sat
  const sinceMonday = (day + 6) % 7;
  return addDays(date, -sinceMonday);
}

export type SpanCadence = Extract<HabitCadence, 'weekly' | 'perMonth' | 'perDays'>;

/** Whether a cadence owes its target across a span of days rather than on each
 *  due day. */
export function isSpanCadence(cadence: HabitCadence): cadence is SpanCadence {
  return cadence === 'weekly' || cadence === 'perMonth' || cadence === 'perDays';
}

export interface HabitSpan {
  start: ISODateString;
  /** Inclusive. */
  end: ISODateString;
}

/** The shortest stretch a `perDays` habit can have: one day would be daily. */
const MIN_SPAN_DAYS = 2;

/**
 * The span containing `date`, by the schedule in force on that date, or null
 * for a day-by-day cadence.
 *
 * A `perDays` habit's stretches run back to back from its anchor — the day it
 * was set to that schedule — the way weeks run from Monday. Fixed stretches
 * rather than "any N days": a sliding window counts every completion in N
 * windows at once, so neither a streak nor a rate of them would mean what it
 * says, and "days left" would have no answer.
 */
export function spanOf(habit: Habit, date: ISODateString): HabitSpan | null {
  const h = habitAsOf(habit, date);
  switch (h.cadence) {
    case 'weekly': {
      const start = weekStartISO(date);
      return { start, end: addDays(start, 6) };
    }
    case 'perMonth': {
      const d = new Date(`${date}T00:00:00`);
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      const month = date.slice(0, 8);
      return { start: `${month}01`, end: `${month}${String(last).padStart(2, '0')}` };
    }
    case 'perDays': {
      const n = Math.max(MIN_SPAN_DAYS, h.intervalDays ?? 7);
      const anchor = h.intervalStartDate ?? habitStart(habit);
      const start = addDays(anchor, Math.floor(daysBetween(anchor, date) / n) * n);
      return { start, end: addDays(start, n - 1) };
    }
    default:
      return null;
  }
}

/** Completions logged from `start` to `end`, inclusive. */
export function completionsBetween(habit: Habit, start: ISODateString, end: ISODateString): number {
  let count = 0;
  for (const d of habit.completedDates) if (d >= start && d <= end) count += 1;
  return count;
}

function target(habit: Habit): number {
  return Math.max(1, habit.targetPerPeriod);
}

/** The target in force on `date` — an edit to it reads from the edit on. */
function targetOn(habit: Habit, date: ISODateString): number {
  return target(habitAsOf(habit, date));
}

/** Number of completions logged on a specific day. */
export function completionsOn(habit: Habit, date: ISODateString): number {
  let count = 0;
  for (const d of habit.completedDates) if (d === date) count += 1;
  return count;
}

/** Any completion logged on this day (used for history strips/heatmaps). */
export function loggedOn(habit: Habit, date: ISODateString): boolean {
  return completionsOn(habit, date) > 0;
}

/** Completions accrued in the period that contains `date`. */
export function periodCompletions(habit: Habit, date: ISODateString): number {
  const span = spanOf(habit, date);
  return span ? completionsBetween(habit, span.start, span.end) : completionsOn(habit, date);
}

/** Whether a habit is scheduled to appear on the given date. A paused day is
 *  not — the one check every surface, the streak and Analytics go through. */
export function isHabitDueOn(habit: Habit, date: ISODateString): boolean {
  // A habit being broken is never owed: its good day is the empty one.
  if (habit.kind === 'quit') return false;
  if (isPausedOn(habit, date)) return false;
  // A challenge that has ended owes nothing more (migration 0059).
  if (habit.endDate && date > habit.endDate) return false;
  // The schedule the habit had on that day, not the one it has now.
  habit = habitAsOf(habit, date);
  switch (habit.cadence) {
    case 'daily':
      return true;
    // A span habit may be done on any day of its span.
    case 'weekly':
    case 'perMonth':
    case 'perDays':
      return true;
    case 'specificDays': {
      const day = new Date(`${date}T00:00:00`).getDay();
      return (habit.scheduleDays ?? []).includes(day);
    }
    case 'interval': {
      const interval = habit.intervalDays ?? 1;
      const anchor = habit.intervalStartDate ?? habitStart(habit);
      const diff = daysBetween(anchor, date);
      return diff >= 0 && diff % interval === 0;
    }
    case 'monthly': {
      // A habit set for the 31st is due on the last day of a shorter month,
      // not skipped for it: February used to have no due day at all.
      const d = new Date(`${date}T00:00:00`);
      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      return d.getDate() === Math.min(habit.monthDay ?? 1, lastDay);
    }
    case 'nthWeekday': {
      // "1st Monday", "3rd Friday", "last Sunday" of the month.
      const d = new Date(`${date}T00:00:00`);
      const targetWeekday = habit.nthWeekday ?? 1;
      const targetNth = habit.nthWeek ?? 1;
      if (d.getDay() !== targetWeekday) return false;
      const dayOfMonth = d.getDate();
      if (targetNth > 0) {
        // The Nth occurrence of that weekday falls in the (N-1)*7+1 to N*7 range.
        const nth = Math.ceil(dayOfMonth / 7);
        return nth === targetNth;
      }
      // Last occurrence: no other same-weekday later in the month.
      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      return dayOfMonth + 7 > lastDay;
    }
    default:
      return true;
  }
}

/** Is the period containing `date` complete (target met)? */
export function isPeriodComplete(habit: Habit, date: ISODateString): boolean {
  return periodCompletions(habit, date) >= targetOn(habit, date);
}

/** Progress (0–1) of the period containing `date`, default today. */
export function progressForPeriod(habit: Habit, date: ISODateString = todayISO()): number {
  return Math.min(1, periodCompletions(habit, date) / targetOn(habit, date));
}

/**
 * Current streak. A day only stays in the run if you *told the app something*
 * about it — either you logged the habit, or you deliberately skipped it. A day
 * you simply left blank ends the streak.
 *
 * The rules, in the order they're applied:
 *   • an owned miss (`keepStreak: false`) ends the run — that's what owning it means
 *   • an excused skip (`keepStreak: true`) is invisible: neither counts nor breaks
 *   • a day that met the target counts
 *   • today is *pending*, never a miss — the day isn't over yet
 *   • a day the habit isn't scheduled on (per its cadence) is invisible
 *   • a grace day from `isGraceDay` (e.g. your period) bridges the run
 *   • anything else — a scheduled day left blank — ends the run
 *
 * This deliberately replaces an earlier rule that forgave one blank day and only
 * broke on two in a row. Forgiving a silent gap made the number mean "roughly
 * kept up", which is not what a streak is being read as. Skipping on purpose is
 * still free — the kindness lives there, where it's a choice you made, rather
 * than in guessing what a blank day meant.
 *
 * Weekly habits break only when a whole week is missed — and, like a day, a
 * week set aside on purpose (an excused skip in it, or a grace day) neither
 * counts nor breaks the run.
 */
/** Lookup: what kind of skip (if any) does this habit have on this date? */
export function skipOn(habit: Habit, date: ISODateString): 'excused' | 'miss' | null {
  const skip = habit.skips?.find((s) => s.date === date);
  if (!skip) return null;
  return skip.keepStreak ? 'excused' : 'miss';
}

/**
 * A span the user set aside on purpose: an excused skip recorded in it, or a
 * grace day or paused day inside it, and no owned miss. The span counterpart
 * of an excused day — before this, a week off with an excused skip still broke
 * a weekly run, while the same skip on a daily habit was invisible.
 */
function spanSetAside(
  habit: Habit,
  span: HabitSpan,
  isGraceDay?: (date: ISODateString) => boolean,
): boolean {
  let setAside = false;
  for (let day = span.start; day <= span.end; day = addDays(day, 1)) {
    const skip = skipOn(habit, day);
    if (skip === 'miss') return false;
    if (skip === 'excused' || isGraceDay?.(day) || isPausedOn(habit, day)) setAside = true;
  }
  return setAside;
}

/** The span containing `date`; a day stands in for one where the schedule then
 *  was day by day, so a walk across a schedule change never stalls. */
function spanOrDay(habit: Habit, date: ISODateString): HabitSpan {
  return spanOf(habit, date) ?? { start: date, end: date };
}

function spanMet(habit: Habit, span: HabitSpan): boolean {
  return completionsBetween(habit, span.start, span.end) >= targetOn(habit, span.start);
}

export function currentStreak(
  habit: Habit,
  opts?: { isGraceDay?: (date: ISODateString) => boolean },
): number {
  if (habit.completedDates.length === 0) return 0;

  if (isSpanCadence(habit.cadence)) {
    const today = todayISO();
    const first = [...habit.completedDates].sort()[0]!;
    const current = spanOrDay(habit, today);
    let streak = 0;
    for (let span = current, i = 0; span.end >= first && i < 2000; i += 1) {
      if (spanMet(habit, span)) streak += 1;
      // This span is still in progress: pending, not a miss.
      else if (span.start !== current.start && !spanSetAside(habit, span, opts?.isGraceDay)) break;
      const prev = spanOrDay(habit, addDays(span.start, -1));
      // Clipped where the schedule changed, so no completion counts twice.
      span = { start: prev.start, end: prev.end < span.start ? prev.end : addDays(span.start, -1) };
    }
    return streak;
  }

  const today = todayISO();
  let count = 0;
  let cursor = today;
  for (let i = 0; i < 400; i += 1) {
    const skip = skipOn(habit, cursor);
    // Owned miss: the run ends here, by the user's own choice.
    if (skip === 'miss') break;
    if (skip === 'excused') {
      // Excused skip: day is invisible to the streak.
      cursor = addDays(cursor, -1);
      continue;
    }
    if (completionsOn(habit, cursor) >= targetOn(habit, cursor)) {
      count += 1;
      cursor = addDays(cursor, -1);
      continue;
    }
    // Nothing logged for this day. Today is still pending, not a miss.
    if (cursor === today) {
      cursor = addDays(cursor, -1);
      continue;
    }
    // A day this habit was never scheduled on can't be a miss — without this a
    // Mon/Wed/Fri habit would "break" every Tuesday.
    if (!isHabitDueOn(habit, cursor)) {
      cursor = addDays(cursor, -1);
      continue;
    }
    // Resting on a grace day (e.g. your period) — bridge it without penalty.
    if (opts?.isGraceDay?.(cursor)) {
      cursor = addDays(cursor, -1);
      continue;
    }
    // A scheduled day left blank: nothing was said about it, so the run ends.
    break;
  }
  return count;
}

/** Longest run ever — same rules as `currentStreak`, so the two agree. */
export function longestStreak(habit: Habit): number {
  if (habit.completedDates.length === 0) return 0;

  if (isSpanCadence(habit.cadence)) {
    // Same rules as the current run: a complete span counts, a span set aside
    // is invisible, the current span is pending, any other span ends the run.
    const today = todayISO();
    let run = 0;
    let best = 0;
    let span = spanOrDay(habit, [...habit.completedDates].sort()[0]!);
    for (let i = 0; span.start <= today && i < 4000; i += 1) {
      if (spanMet(habit, span)) {
        run += 1;
        best = Math.max(best, run);
      } else if (span.end < today && !spanSetAside(habit, span)) {
        run = 0;
      }
      const next = spanOrDay(habit, addDays(span.end, 1));
      span = { start: next.start > span.end ? next.start : addDays(span.end, 1), end: next.end };
    }
    return best;
  }

  // Daily: walk forward from the first completion. Mirrors `currentStreak` —
  // logged or deliberately-skipped days keep a run alive, a scheduled day left
  // blank ends it.
  const sorted = [...habit.completedDates].sort();
  const today = todayISO();
  let cursor = sorted[0]!;
  let run = 0;
  let best = 0;
  for (let i = 0; cursor <= today && i < 4000; i += 1) {
    const skip = skipOn(habit, cursor);
    if (completionsOn(habit, cursor) >= targetOn(habit, cursor)) {
      run += 1;
      best = Math.max(best, run);
    } else if (skip === 'miss') {
      run = 0;
    } else if (skip === 'excused' || cursor === today || !isHabitDueOn(habit, cursor)) {
      // Invisible to the run: excused, still pending, or not scheduled.
    } else {
      run = 0;
    }
    cursor = addDays(cursor, 1);
  }
  return best;
}

// The week-so-far and last-N-days rates that lived here counted every calendar
// day, so a Monday–Wednesday–Friday habit kept perfectly read 3/7 and 43%.
// They are replaced by `weekProgress` (`habitDay.ts`) and Analytics'
// `buildHabitRollUp`, which count only the days a habit was scheduled.

export function totalCompletions(habit: Habit): number {
  return habit.completedDates.length;
}

// ── Mutation helpers (pure) ──────────────────────────────────────────────────
/** Append one completion for today. */
export function addCompletion(
  dates: ISODateString[],
  date: ISODateString = todayISO(),
): ISODateString[] {
  return [...dates, date];
}

/** Remove a single completion for `date` (the most recent matching entry). */
export function removeCompletion(
  dates: ISODateString[],
  date: ISODateString = todayISO(),
): ISODateString[] {
  const idx = dates.lastIndexOf(date);
  if (idx === -1) return dates;
  return [...dates.slice(0, idx), ...dates.slice(idx + 1)];
}
