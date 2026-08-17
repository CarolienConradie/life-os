import { Habit, ISODateString } from '@/types';

import { addDays, daysBetween, todayISO } from './date';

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
  return habit.cadence === 'weekly'
    ? completionsInWeek(habit, weekStartISO(date))
    : completionsOn(habit, date);
}

/** Whether a habit is scheduled to appear on the given date. */
export function isHabitDueOn(habit: Habit, date: ISODateString): boolean {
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
      const anchor = habit.intervalStartDate ?? habit.createdAt.slice(0, 10);
      const diff = daysBetween(anchor, date);
      return diff >= 0 && diff % interval === 0;
    }
    case 'monthly': {
      const dayOfMonth = new Date(`${date}T00:00:00`).getDate();
      return dayOfMonth === (habit.monthDay ?? 1);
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
  return periodCompletions(habit, date) >= target(habit);
}

/** Progress (0–1) of the period containing `date`, default today. */
export function progressForPeriod(habit: Habit, date: ISODateString = todayISO()): number {
  return Math.min(1, periodCompletions(habit, date) / target(habit));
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
 * Weekly habits are unchanged: they break only when a whole week is missed.
 */
/** Lookup: what kind of skip (if any) does this habit have on this date? */
export function skipOn(habit: Habit, date: ISODateString): 'excused' | 'miss' | null {
  const skip = habit.skips?.find((s) => s.date === date);
  if (!skip) return null;
  return skip.keepStreak ? 'excused' : 'miss';
}

export function currentStreak(
  habit: Habit,
  opts?: { isGraceDay?: (date: ISODateString) => boolean },
): number {
  if (habit.completedDates.length === 0) return 0;

  if (habit.cadence === 'weekly') {
    const thisWeek = weekStartISO(todayISO());
    let cursor: ISODateString;
    if (completionsInWeek(habit, thisWeek) >= target(habit)) cursor = thisWeek;
    else if (completionsInWeek(habit, addDays(thisWeek, -7)) >= target(habit))
      cursor = addDays(thisWeek, -7);
    else return 0;

    let streak = 0;
    while (completionsInWeek(habit, cursor) >= target(habit)) {
      streak += 1;
      cursor = addDays(cursor, -7);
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
    if (completionsOn(habit, cursor) >= target(habit)) {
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
  const t = target(habit);

  if (habit.cadence === 'weekly') {
    const completeWeeks = [...new Set(habit.completedDates.map((d) => weekStartISO(d)))]
      .filter((start) => completionsInWeek(habit, start) >= t)
      .sort();
    if (completeWeeks.length === 0) return 0;
    let best = 1;
    let run = 1;
    for (let i = 1; i < completeWeeks.length; i += 1) {
      if (addDays(completeWeeks[i - 1]!, 7) === completeWeeks[i]!) {
        run += 1;
        best = Math.max(best, run);
      } else {
        run = 1;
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
    if (completionsOn(habit, cursor) >= t) {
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

/** Days completed in the current Mon–Sun week so far (0–7) — the honest, soft metric. */
export function completeDaysInWeek(
  habit: Habit,
  weekStart: ISODateString = weekStartISO(todayISO()),
): number {
  const today = todayISO();
  let n = 0;
  for (let i = 0; i < 7; i += 1) {
    const d = addDays(weekStart, i);
    if (d <= today && completionsOn(habit, d) >= target(habit)) n += 1;
  }
  return n;
}

/** True when the habit's *current* period is complete. */
export function isCompletedOn(habit: Habit, date: ISODateString): boolean {
  return isPeriodComplete(habit, date);
}

/** Completion ratio over the last `periods` (days for daily, weeks for weekly). */
export function completionRate(habit: Habit, periods = 7): number {
  const step = habit.cadence === 'weekly' ? 7 : 1;
  const anchor = habit.cadence === 'weekly' ? weekStartISO(todayISO()) : todayISO();
  let hits = 0;
  for (let i = 0; i < periods; i += 1) {
    const cursor = addDays(anchor, -i * step);
    if (isPeriodComplete(habit, cursor)) hits += 1;
  }
  return hits / periods;
}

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
