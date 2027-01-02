import type { Habit, ISODateString } from '@/types';

import { addDays, todayISO } from './date';
import { isScheduledOn } from './habitDay';
import { completionsOn, currentStreak, isSpanCadence, skipOn } from './streak';

/**
 * Habits as a grid: one row per habit, one column per day.
 *
 * The day-by-day list answers "what did I do on Tuesday". It cannot answer "how
 * is this habit actually going", because one habit's fortnight is scattered
 * across fourteen separate cards. A grid puts that fortnight on one line, where
 * its shape (a solid run, a ragged patch, a clean stop) is visible at a
 * glance.
 *
 * Three distinctions the grid exists to preserve
 *
 * **A day the habit was not scheduled is not a missed day.** A Mon/Wed/Fri
 * habit has four unscheduled days a week; colouring those like a lapse would
 * make every non-daily habit look broken. `unscheduled` is its own status and
 * is excluded from the adherence denominator, which is why that figure reads
 * "4 of 6" rather than "4 of 14".
 *
 * **A span habit has no per-day obligation at all.** Its target is "3 times
 * this week" (or month, or stretch), so no individual blank day is a miss and no individual day can be
 * held against it. Those rows report days completed and withhold a ratio
 * entirely, rather than inventing a denominator that would read as 100% every
 * time.
 *
 * **An excused skip is not an absence.** A recorded decision stays visually and
 * numerically distinct from a silent blank, because the days a habit gets
 * excused are not a random sample of days.
 */

export type HabitDayStatus =
  /** Completed: the day's target was met. */
  | 'done'
  /** Logged at least once, but short of a multi-count day's target. */
  | 'partial'
  /** Explicitly skipped, streak kept. A decision, not an absence. */
  | 'excused'
  /** Explicitly skipped as an owned miss. */
  | 'missed-owned'
  /** Scheduled, past, and nothing recorded either way. */
  | 'missed'
  /** Scheduled for today and still open: the day is not over. */
  | 'open'
  /** Not scheduled that day. Not a miss, and in no denominator. */
  | 'unscheduled';

export interface HabitDayCell {
  date: ISODateString;
  status: HabitDayStatus;
  /** Completions logged that day. Above 1 only for multi-count habits. */
  count: number;
  /** The daily target, for reading `count` against. */
  target: number;
  /** A note was written about this day (migration 0057). */
  noted: boolean;
}

export interface HabitHistoryRow {
  habit: Habit;
  cells: HabitDayCell[];
  /** Days that settled with an obligation: the adherence denominator. */
  scheduled: number;
  /** Days something was logged. */
  completed: number;
  /** Days explicitly skipped, either mode. */
  skipped: number;
  /**
   * Completed / scheduled. Null when the habit has no per-day obligation
   * (weekly) or nothing was scheduled in the window, and a null ratio is not
   * 0%: a habit with no opportunity to lapse did not lapse.
   */
  adherence: number | null;
  streak: number;
}

export interface HabitHistory {
  /** Oldest first, so a row reads left to right as time. */
  dates: ISODateString[];
  rows: HabitHistoryRow[];
}

/**
 * Whether this habit owes anything on this particular day.
 *
 * Deliberately stricter than `isHabitDueOn`, which answers "may this be logged
 * today" and so returns true every day for a weekly habit. A grid cell is a
 * claim about one day, and a weekly habit makes no claim about any single one.
 * Nor does any habit about a day before it started.
 */
function hasDailyObligation(habit: Habit, date: ISODateString): boolean {
  if (isSpanCadence(habit.cadence)) return false;
  return isScheduledOn(habit, date);
}

function statusFor(habit: Habit, date: ISODateString, today: ISODateString): HabitDayStatus {
  const count = completionsOn(habit, date);
  const target = Math.max(1, habit.targetPerPeriod);

  if (count > 0) {
    // A span habit's target spans its week, month or stretch, so any
    // completion is a whole contribution on the day it happened, never a
    // partial one.
    if (isSpanCadence(habit.cadence)) return 'done';
    return count >= target ? 'done' : 'partial';
  }

  const skip = skipOn(habit, date);
  if (skip === 'excused') return 'excused';
  if (skip === 'miss') return 'missed-owned';

  if (!hasDailyObligation(habit, date)) return 'unscheduled';
  return date === today ? 'open' : 'missed';
}

/** The last `days` days of every habit given, oldest column first. */
export function buildHabitHistory(
  habits: Habit[],
  days: number,
  today: ISODateString = todayISO(),
): HabitHistory {
  const dates = Array.from({ length: days }, (_, i) => addDays(today, -(days - 1 - i)));

  const rows = habits.map<HabitHistoryRow>((habit) => {
    const cells = dates.map<HabitDayCell>((date) => ({
      date,
      status: statusFor(habit, date, today),
      count: completionsOn(habit, date),
      target: Math.max(1, habit.targetPerPeriod),
      noted: !!habit.notes?.[date],
    }));

    const logged = cells.filter((c) => c.status === 'done' || c.status === 'partial');
    const skipped = cells.filter(
      (c) => c.status === 'excused' || c.status === 'missed-owned',
    ).length;
    // Today is still open, so it belongs to neither half of the ratio: a habit
    // not yet done at 9am has not lapsed.
    const settled = cells.filter((c) => c.status !== 'unscheduled' && c.status !== 'open');

    const perDay = !isSpanCadence(habit.cadence);

    return {
      habit,
      cells,
      scheduled: perDay ? settled.length : 0,
      completed: logged.length,
      skipped,
      adherence:
        perDay && settled.length > 0
          ? settled.filter((c) => c.status === 'done' || c.status === 'partial').length /
            settled.length
          : null,
      streak: currentStreak(habit),
    };
  });

  return { dates, rows };
}
