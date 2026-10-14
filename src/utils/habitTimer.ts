import type { Habit, HabitMeasure, ISODateString } from '@/types';

import { localDayOf } from './date';
import { isMeasured } from './habitMeasure';

/**
 * A timer on a habit measured in minutes (migration 0056).
 *
 * Only the moment it started is stored, on the habit itself. The minutes are
 * worked out from that when it stops — never counted up by the app while it
 * runs — so closing the app, reloading it or leaving it in the background
 * loses nothing, and a timer started on the phone can be stopped on the
 * laptop. Stopping logs the minutes as an amount, like any other, against the
 * day the session began: a sit that started at 23:50 belongs to that evening.
 */

type Timed = Habit & { measure: HabitMeasure & { kind: 'minutes' } };

/** Whether a habit can be timed: measured, in minutes. */
export function canTime(habit: Habit): habit is Timed {
  return isMeasured(habit) && habit.measure.kind === 'minutes';
}

export function isTiming(habit: Habit): boolean {
  return !!habit.timerStartedAt;
}

/** Time on the running timer, in milliseconds; 0 when none is running. A
 *  start in the future — another device's clock ahead of this one — reads 0. */
export function timerElapsedMs(habit: Habit, now: Date = new Date()): number {
  if (!habit.timerStartedAt) return 0;
  return Math.max(0, now.getTime() - Date.parse(habit.timerStartedAt));
}

/** Whole minutes, to the nearest. Under half a minute is none: a tap, not a
 *  session. */
export function timerMinutes(ms: number): number {
  return Math.round(ms / 60_000);
}

/** The day a running timer's minutes go to: the day it began. */
export function timerDay(habit: Habit): ISODateString | null {
  return habit.timerStartedAt ? localDayOf(habit.timerStartedAt) : null;
}

/**
 * Long enough to be a timer left running rather than a session: three times
 * the day's target, and never under three hours. Stopping one of these asks
 * for the minutes instead of logging them.
 */
export function looksForgotten(habit: Timed, minutes: number): boolean {
  return minutes > Math.max(180, 3 * habit.measure.target);
}

/** "0:42", "12:05", "1:02:09". */
export function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
