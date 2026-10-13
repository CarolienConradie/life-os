import { Habit, ISODateString } from '@/types';

import { addDays, daysBetween, localDayOf, todayISO } from './date';
import { isPausedOn } from './habitPause';
import { habitAsOf } from './habitSchedule';

/**
 * Habit completion engine.
 *
 * `habit.completedDates` is a multiset of ISO dates (one entry per logged
 * completion). All progress and streak logic derives from it, parameterised by
 * the habit's cadence (`daily` | `weekly`) and `targetPerPeriod`:
 *
 *   • a daily habit's "period" is a day; it's complete when the day has
 *     `targetPerPeriod` completions.
 *   • a weekly habit's "period" is a Mon–Sun week; complete when the week has
 *     `targetPerPeriod` completions.
 */

/** Monday-start week beginning for a date. */
export function weekStartISO(date: ISODateString): ISODateString {
  const day = new Date(`${date}T00:00:00`).getDay(); // 0=Sun..6=Sat
  const sinceMonday = (day + 6) % 7;
  return addDays(date, -sinceMonday);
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

/** Completions logged within the Mon–Sun week containing `weekStart`. */
export function completionsInWeek(habit: Habit, weekStart: ISODateString): number {
  const end = addDays(weekStart, 6);
  let count = 0;
  for (const d of habit.completedDates) if (d >= weekStart && d <= end) count += 1;
  return count;
}

/** Any completion logged on this day (used for history strips/heatmaps). */
export function loggedOn(habit: Habit, date: ISODateString): boolean {
  return completionsOn(habit, date) > 0;
}

/** Completions accrued in the period that contains `date`. */
export function periodCompletions(habit: Habit, date: ISODateString): number {
  return habitAsOf(habit, date).cadence === 'weekly'
    ? completionsInWeek(habit, weekStartISO(date))
    : completionsOn(habit, date);
}

/** Whether a habit is scheduled to appear on the given date. A paused day is
 *  not — the one check every surface, the streak and Analytics go through. */
export function isHabitDueOn(habit: Habit, date: ISODateString): boolean {
  // A habit being broken is never owed: its good day is the empty one.
  if (habit.kind === 'quit') return false;
  if (isPausedOn(habit, date)) return false;
  // The schedule the habit had on that day, not the one it has now.
  habit = habitAsOf(habit, date);
  switch (habit.cadence) {
    case 'daily':
      return true;
    case 'weekly':
      return true;
    case 'specificDays': {
      const day = new Date(`${date}T00:00:00`).getDay();
      return (habit.scheduleDays ?? []).includes(day);
    }
    case 'interval': {
      const interval = habit.intervalDays ?? 1;
      const anchor = habit.intervalStartDate ?? localDayOf(habit.createdAt);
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
 * A week the user set aside on purpose: an excused skip recorded in it, or a
 * grace day inside it, and no owned miss. The weekly counterpart of an
 * excused day — before this, a week off with an excused skip still broke a
 * weekly run, while the same skip on a daily habit was invisible.
 */
function weekSetAside(
  habit: Habit,
  weekStart: ISODateString,
  isGraceDay?: (date: ISODateString) => boolean,
): boolean {
  let setAside = false;
  for (let i = 0; i < 7; i += 1) {
    const day = addDays(weekStart, i);
    const skip = skipOn(habit, day);
    if (skip === 'miss') return false;
    if (skip === 'excused' || isGraceDay?.(day) || isPausedOn(habit, day)) setAside = true;
  }
  return setAside;
}

export function currentStreak(
  habit: Habit,
  opts?: { isGraceDay?: (date: ISODateString) => boolean },
): number {
  if (habit.completedDates.length === 0) return 0;

  if (habit.cadence === 'weekly') {
    const thisWeek = weekStartISO(todayISO());
    const firstWeek = weekStartISO([...habit.completedDates].sort()[0]!);
    let streak = 0;
    for (let cursor = thisWeek; cursor >= firstWeek; cursor = addDays(cursor, -7)) {
      if (completionsInWeek(habit, cursor) >= targetOn(habit, cursor)) {
        streak += 1;
        continue;
      }
      // This week is still in progress: pending, not a miss.
      if (cursor === thisWeek) continue;
      if (weekSetAside(habit, cursor, opts?.isGraceDay)) continue;
      break;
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

  if (habit.cadence === 'weekly') {
    // Same rules as the current run: a complete week counts, a week set aside
    // is invisible, this week is pending, any other week ends the run.
    const thisWeek = weekStartISO(todayISO());
    let run = 0;
    let best = 0;
    const first = weekStartISO([...habit.completedDates].sort()[0]!);
    for (let cursor = first; cursor <= thisWeek; cursor = addDays(cursor, 7)) {
      if (completionsInWeek(habit, cursor) >= targetOn(habit, cursor)) {
        run += 1;
        best = Math.max(best, run);
      } else if (cursor !== thisWeek && !weekSetAside(habit, cursor)) {
        run = 0;
      }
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
