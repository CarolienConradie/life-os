import { Habit, ISODateString } from '@/types';
import { addDays, todayISO } from './date';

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

/** Is the period containing `date` complete (target met)? */
export function isPeriodComplete(habit: Habit, date: ISODateString): boolean {
  return periodCompletions(habit, date) >= target(habit);
}

/** Progress (0–1) of the period containing `date`, default today. */
export function progressForPeriod(habit: Habit, date: ISODateString = todayISO()): number {
  return Math.min(1, periodCompletions(habit, date) / target(habit));
}

/**
 * Current streak — consecutive complete periods counting back from now. The
 * streak isn't broken until a whole period is missed, so an incomplete current
 * period still counts the run up to the previous complete one.
 */
export function currentStreak(habit: Habit): number {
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
  let cursor: ISODateString;
  if (completionsOn(habit, today) >= target(habit)) cursor = today;
  else if (completionsOn(habit, addDays(today, -1)) >= target(habit)) cursor = addDays(today, -1);
  else return 0;

  let streak = 0;
  while (completionsOn(habit, cursor) >= target(habit)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** Longest run of consecutive complete periods over all history. */
export function longestStreak(habit: Habit): number {
  if (habit.completedDates.length === 0) return 0;
  const t = target(habit);
  const step = habit.cadence === 'weekly' ? 7 : 1;

  // Unique period-start dates that are complete, sorted ascending.
  const completePeriods = [
    ...new Set(
      habit.completedDates.map((d) => (habit.cadence === 'weekly' ? weekStartISO(d) : d))
    ),
  ]
    .filter((start) =>
      habit.cadence === 'weekly'
        ? completionsInWeek(habit, start) >= t
        : completionsOn(habit, start) >= t
    )
    .sort();

  if (completePeriods.length === 0) return 0;

  let best = 1;
  let run = 1;
  for (let i = 1; i < completePeriods.length; i += 1) {
    if (addDays(completePeriods[i - 1]!, step) === completePeriods[i]!) {
      run += 1;
      best = Math.max(best, run);
    } else {
      run = 1;
    }
  }
  return best;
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
export function addCompletion(dates: ISODateString[], date: ISODateString = todayISO()): ISODateString[] {
  return [...dates, date];
}

/** Remove a single completion for `date` (the most recent matching entry). */
export function removeCompletion(dates: ISODateString[], date: ISODateString = todayISO()): ISODateString[] {
  const idx = dates.lastIndexOf(date);
  if (idx === -1) return dates;
  return [...dates.slice(0, idx), ...dates.slice(idx + 1)];
}
