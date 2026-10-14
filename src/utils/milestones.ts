import type { Habit, ISODateString } from '@/types';

import { isSpanCadence } from './streak';

/**
 * Streak milestones — the moment of delight, and only the moment.
 *
 * Marks, not a ladder: 7 and 30 because people count in weeks and months, 66
 * because it is the median time to automaticity in the one study people cite
 * (Lally et al., 2010 — the range ran from 18 to 254 days, so it is a landmark,
 * not a promise), and 100 because it is 100. A weekly habit's streak is in
 * weeks, so it gets its own marks: a month, a quarter, half a year, a year. A
 * monthly one's is in months — a quarter, half a year, a year, two — and a
 * stretch habit's counts its stretches on the week marks.
 *
 * `streakMilestone` existed in the feedback module from the start and nothing
 * ever fired it.
 */
export const DAY_MILESTONES = [7, 30, 66, 100] as const;
export const WEEK_MILESTONES = [4, 12, 26, 52] as const;
export const MONTH_MILESTONES = [3, 6, 12, 24] as const;

/**
 * The mark a streak just crossed, going from `before` to `after`, or null.
 * The largest one, if a back-filled day jumped the streak past two.
 */
export function milestoneCrossed(
  habit: Pick<Habit, 'cadence'>,
  before: number,
  after: number,
): number | null {
  const marks =
    habit.cadence === 'perMonth'
      ? MONTH_MILESTONES
      : isSpanCadence(habit.cadence)
        ? WEEK_MILESTONES
        : DAY_MILESTONES;
  return [...marks].reverse().find((m) => before < m && after >= m) ?? null;
}

/** What a streak is counted in: "days", "weeks", "months", "stretches of 10 days". */
export function streakUnits(habit: Pick<Habit, 'cadence' | 'intervalDays'>): string {
  if (habit.cadence === 'weekly') return 'weeks';
  if (habit.cadence === 'perMonth') return 'months';
  if (habit.cadence === 'perDays') return `stretches of ${habit.intervalDays ?? 7} days`;
  return 'days';
}

/**
 * Once per run, not once per tap: untick a habit and tick it again and the
 * streak crosses the same mark twice in a minute. A mark is celebrated once per
 * habit per day, which is the only way the same run can reach it twice.
 */
const celebrated = new Map<string, ISODateString>();

export function shouldCelebrate(habitId: string, mark: number, today: ISODateString): boolean {
  const key = `${habitId}:${mark}`;
  if (celebrated.get(key) === today) return false;
  celebrated.set(key, today);
  return true;
}

/** Tests only: forget what has been celebrated. */
export function resetCelebrated(): void {
  celebrated.clear();
}
