import type { Habit, ISODateString } from '@/types';

import { buildHabitPeriods } from './analytics/habits';
import { addDays, daysBetween } from './date';
import { type ChallengeDay, challengeDay, habitStart } from './habitLife';
import { isOverOn, isQuitHabit } from './habitQuit';

export interface ChallengeProgress extends ChallengeDay {
  /** Periods kept so far — days, or weeks for a weekly habit — or, for a
   *  habit being broken, days with nothing over the allowance recorded. */
  kept: number;
  /** Periods decided so far, out of which `kept`. */
  counted: number;
}

/**
 * Where a challenge stands: "Day 12 of 30 · 11 of 12 kept".
 *
 * Counted from the same periods as the rates (`buildHabitPeriods`), so a
 * challenge's score and its habit's rate agree — today undecided is out of
 * both halves, as everywhere else. Null for a habit with no end.
 */
export function challengeProgress(habit: Habit, today: ISODateString): ChallengeProgress | null {
  const day = challengeDay(habit, today);
  if (!day) return null;
  const start = habitStart(habit);
  // A finished challenge is read whole: its last day is over.
  const asOf = day.finished ? addDays(habit.endDate!, 1) : today;
  const span = daysBetween(start, asOf) + 1;
  if (span <= 0) return { ...day, kept: 0, counted: 0 };

  if (isQuitHabit(habit)) {
    // Every day elapsed counts; a day is kept unless it went over.
    const last = day.finished ? habit.endDate! : today;
    let counted = 0;
    let kept = 0;
    for (let d = start; d <= last; d = addDays(d, 1)) {
      counted += 1;
      if (!isOverOn(habit, d)) kept += 1;
    }
    return { ...day, kept, counted };
  }

  const periods = buildHabitPeriods(habit, span, asOf);
  return {
    ...day,
    kept: periods.filter((p) => p.credited >= p.planned).length,
    counted: periods.length,
  };
}

/** "Day 12 of 30", "Starts in 3 days", "Finished · 27 of 30 kept". */
export function challengeLabel(habit: Habit, today: ISODateString): string | null {
  const p = challengeProgress(habit, today);
  if (!p) return null;
  const word = isQuitHabit(habit) ? 'clear' : 'kept';
  if (p.finished) return `Finished · ${p.kept} of ${p.counted} ${word}`;
  if (p.day === 0) {
    const wait = daysBetween(today, habitStart(habit));
    return `Starts in ${wait} ${wait === 1 ? 'day' : 'days'}`;
  }
  return `Day ${p.day} of ${p.length}`;
}
