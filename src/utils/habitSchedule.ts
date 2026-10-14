import type { Habit, HabitSchedule, ISODateString } from '@/types';

import { localDayOf } from './date';

/**
 * A habit's schedule as it was on a day (migration 0054).
 *
 * Every reader of "was this day due" — the streak, the day's list, the rates,
 * Analytics, the reminders — asks `isHabitDueOn`, and `isHabitDueOn` asks
 * `habitAsOf` first. So an edit to the schedule changes the days from the edit
 * on and leaves the days before it as they were: a daily habit made
 * Monday–Wednesday–Friday today still owes last month's Tuesdays.
 *
 * One limit, said rather than hidden: a change between a weekly target and a
 * schedule of days changes what a *period* is (a week, or a day), and the
 * period structure is still the habit's current one. A window spanning that
 * kind of change is read in the current kind; a change of days or of target
 * within one kind is read exactly.
 */

const SCHEDULE_KEYS = [
  'cadence',
  'targetPerPeriod',
  'scheduleDays',
  'intervalDays',
  'intervalStartDate',
  'monthDay',
  'nthWeek',
  'nthWeekday',
] as const;

/** The schedule fields of a habit, dated. */
function scheduleOf(habit: Habit, from: ISODateString): HabitSchedule {
  return {
    from,
    cadence: habit.cadence,
    targetPerPeriod: habit.targetPerPeriod,
    ...(habit.scheduleDays && { scheduleDays: [...habit.scheduleDays] }),
    ...(habit.intervalDays !== undefined && { intervalDays: habit.intervalDays }),
    ...(habit.intervalStartDate && { intervalStartDate: habit.intervalStartDate }),
    ...(habit.monthDay !== undefined && { monthDay: habit.monthDay }),
    ...(habit.nthWeek !== undefined && { nthWeek: habit.nthWeek }),
    ...(habit.nthWeekday !== undefined && { nthWeekday: habit.nthWeekday }),
  };
}

/**
 * The habit with the schedule in force on `date`. From the latest logged
 * change on, that is the habit as it is now — its own columns are the truth for
 * today, and a log that drifted from them must not override them.
 */
export function habitAsOf(habit: Habit, date: ISODateString): Habit {
  const log = habit.scheduleLog;
  if (!log || log.length === 0 || date >= log[log.length - 1]!.from) return habit;
  let entry = log[0]!;
  for (const e of log) if (e.from <= date) entry = e;
  return {
    ...habit,
    cadence: entry.cadence,
    targetPerPeriod: entry.targetPerPeriod,
    scheduleDays: entry.scheduleDays,
    intervalDays: entry.intervalDays,
    intervalStartDate: entry.intervalStartDate,
    monthDay: entry.monthDay,
    nthWeek: entry.nthWeek,
    nthWeekday: entry.nthWeekday,
  };
}

/** Whether two schedules would read any day differently. */
function sameSchedule(a: Habit, b: Habit): boolean {
  const days = (h: Habit) => [...(h.scheduleDays ?? [])].sort().join(',');
  if (a.cadence !== b.cadence || a.targetPerPeriod !== b.targetPerPeriod) return false;
  switch (a.cadence) {
    case 'specificDays':
      return days(a) === days(b);
    case 'interval':
    case 'perDays':
      return a.intervalDays === b.intervalDays && a.intervalStartDate === b.intervalStartDate;
    case 'monthly':
      return a.monthDay === b.monthDay;
    case 'nthWeekday':
      return a.nthWeek === b.nthWeek && a.nthWeekday === b.nthWeekday;
    default:
      return true;
  }
}

/**
 * The `scheduleLog` an edit needs, or nothing when the edit leaves the
 * schedule as it was. The first change writes the old schedule from the
 * habit's first day and the new one from today; a later change adds today's;
 * a second change on the same day replaces it.
 */
export function withScheduleChange(
  habit: Habit,
  patch: Partial<Habit>,
  today: ISODateString,
): Pick<Habit, 'scheduleLog'> | Record<string, never> {
  if (!SCHEDULE_KEYS.some((k) => k in patch)) return {};
  const next = { ...habit, ...patch };
  if (sameSchedule(habit, next)) return {};
  const born = localDayOf(habit.createdAt);
  const log =
    habit.scheduleLog && habit.scheduleLog.length > 0
      ? habit.scheduleLog
      : [scheduleOf(habit, born)];
  return { scheduleLog: [...log.filter((e) => e.from < today), scheduleOf(next, today)] };
}

/** Days within (from, to] the schedule changed — for saying so beside a rate. */
export function scheduleChangesWithin(
  habit: Habit,
  from: ISODateString,
  to: ISODateString,
): ISODateString[] {
  return (habit.scheduleLog ?? [])
    .slice(1)
    .map((e) => e.from)
    .filter((d) => d > from && d <= to);
}
