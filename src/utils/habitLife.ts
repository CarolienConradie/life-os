import type { Habit, ISODateString } from '@/types';

import { daysBetween, localDayOf } from './date.ts';

/**
 * When a habit begins and, for a challenge, ends (migration 0059).
 *
 * Every "nothing before the habit existed" rule — the day's list, the streak,
 * the rates, Analytics, the export, the heatmap — asks `habitStart`, so a habit
 * set up today for Monday is not missed on Saturday and Sunday, and one carried
 * over from elsewhere counts from when it really began. `isHabitDueOn` asks
 * `habitEnd`, so a finished challenge stops being owed everywhere at once.
 */

export function habitStart(habit: Pick<Habit, 'startDate' | 'createdAt'>): ISODateString {
  return habit.startDate ?? localDayOf(habit.createdAt);
}

export function habitEnd(habit: Pick<Habit, 'endDate'>): ISODateString | null {
  return habit.endDate ?? null;
}

/** Whether `date` falls inside the habit's life: on or after its start, and
 *  not after a challenge's last day. */
export function isLiveOn(
  habit: Pick<Habit, 'startDate' | 'createdAt' | 'endDate'>,
  date: ISODateString,
): boolean {
  const end = habitEnd(habit);
  return habitStart(habit) <= date && (end === null || date <= end);
}

export interface ChallengeDay {
  /** 1-based day of the challenge, capped at its length. */
  day: number;
  length: number;
  /** Past its last day. */
  finished: boolean;
}

/** "Day 12 of 30" — or null for a habit with no end. Before it starts, day 0. */
export function challengeDay(
  habit: Pick<Habit, 'startDate' | 'createdAt' | 'endDate'>,
  today: ISODateString,
): ChallengeDay | null {
  const end = habitEnd(habit);
  if (end === null) return null;
  const start = habitStart(habit);
  const length = daysBetween(start, end) + 1;
  const day = Math.max(0, Math.min(length, daysBetween(start, today) + 1));
  return { day, length, finished: today > end };
}
