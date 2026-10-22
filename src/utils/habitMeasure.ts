import type { Habit, HabitAmount, HabitMeasure, ISODateString } from '@/types';

import { todayISO } from './date.ts';

/**
 * Habits measured in an amount — "2,000 ml", "20 pages", "30 minutes" —
 * rather than counted in taps (migration 0051).
 *
 * The amounts live in `amountLog`; `completedDates` holds a day exactly once
 * when that day's total reaches the target, and not at all when it falls
 * short. Everything that counts days — the streak, every rate, Analytics, the
 * export — reads `completedDates` and needs to know nothing about amounts.
 * These helpers are the only place the two are kept in step.
 */

export function isMeasured(habit: Habit): habit is Habit & { measure: HabitMeasure } {
  return !!habit.measure;
}

/** What was logged on a day, in the habit's unit. */
export function dayAmount(habit: Habit, date: ISODateString): number {
  let total = 0;
  for (const e of habit.amountLog ?? []) if (e.date === date) total += e.value;
  return total;
}

type MeasurePatch = Pick<Habit, 'amountLog' | 'completedDates' | 'completionLog'>;

/**
 * The patch that logs `value` toward `date`. `completedDates` gains the day
 * the moment its total reaches the target; `completionLog` records that moment
 * when it happens on the day itself, and nothing when the amount is back-dated.
 */
export function logAmount(
  habit: Habit & { measure: HabitMeasure },
  date: ISODateString,
  value: number,
  now: Date = new Date(),
  today: ISODateString = todayISO(),
): MeasurePatch {
  const entry: HabitAmount = { date, value, at: date === today ? now.toISOString() : null };
  return withAmountLog(habit, [...(habit.amountLog ?? []), entry], date, now, today);
}

/** The patch that takes off the last amount logged on `date`. */
export function removeLastAmount(
  habit: Habit & { measure: HabitMeasure },
  date: ISODateString,
  now: Date = new Date(),
  today: ISODateString = todayISO(),
): MeasurePatch {
  const log = habit.amountLog ?? [];
  let last = -1;
  for (let i = log.length - 1; i >= 0; i -= 1) {
    if (log[i]!.date === date) {
      last = i;
      break;
    }
  }
  if (last === -1) return withAmountLog(habit, log, date, now, today);
  return withAmountLog(habit, [...log.slice(0, last), ...log.slice(last + 1)], date, now, today);
}

/**
 * Keep `completedDates` and `completionLog` in step with a new amount log —
 * for the day that changed, and only that day. Re-reading every day would
 * un-complete any day done before the habit was measured, which has a
 * completion and no amounts.
 */
export function withAmountLog(
  habit: Habit & { measure: HabitMeasure },
  amountLog: HabitAmount[],
  date: ISODateString,
  now: Date,
  today: ISODateString,
): MeasurePatch {
  const total = amountLog.filter((e) => e.date === date).reduce((s, e) => s + e.value, 0);
  const met = total >= habit.measure.target;
  const was = habit.completedDates.includes(date);
  const completionLog = habit.completionLog ?? [];
  if (met && !was) {
    return {
      amountLog,
      completedDates: [...habit.completedDates, date],
      completionLog:
        date === today ? [...completionLog, { date, at: now.toISOString() }] : completionLog,
    };
  }
  if (!met && was) {
    return {
      amountLog,
      completedDates: habit.completedDates.filter((d) => d !== date),
      completionLog: completionLog.filter((e) => e.date !== date),
    };
  }
  return { amountLog, completedDates: habit.completedDates, completionLog };
}

/** "1,250 ml", "20 pages", "1 h 15 min". */
export function formatAmount(value: number, measure: HabitMeasure): string {
  if (measure.kind === 'minutes') {
    const rounded = Math.round(value);
    if (rounded < 60) return `${rounded} min`;
    const h = Math.floor(rounded / 60);
    const m = rounded % 60;
    return m === 0 ? `${h} h` : `${h} h ${m} min`;
  }
  const shown = Number.isInteger(value) ? value : Math.round(value * 10) / 10;
  return `${shown.toLocaleString()} ${measure.unit}`;
}

/** "12 of 20 pages", "40 min of 1 h". */
export function progressLabel(value: number, measure: HabitMeasure): string {
  if (measure.kind === 'minutes') {
    return `${formatAmount(value, measure)} of ${formatAmount(measure.target, measure)}`;
  }
  const shown = Number.isInteger(value) ? value : Math.round(value * 10) / 10;
  return `${shown.toLocaleString()} of ${formatAmount(measure.target, measure)}`;
}

/**
 * The amounts offered as one-tap chips: a quarter, a half and the whole target
 * rounded to numbers people actually log, and — once a day has started —
 * exactly what is left. Minutes get the usual blocks instead.
 *
 * Fixed fractions rather than amounts learned from the log, on purpose: a chip
 * that moves under your thumb from one day to the next is worse than one that
 * is never quite your usual glass.
 */
export function quickAmounts(measure: HabitMeasure, loggedToday: number): number[] {
  const base =
    measure.kind === 'minutes'
      ? [5, 10, 15, 30]
      : [0.25, 0.5, 1].map((f) => roundNicely(measure.target * f));
  const left = measure.target - loggedToday;
  const chips = loggedToday > 0 && left > 0 ? [...base, roundNicely(left, true)] : base;
  return [...new Set(chips.filter((v) => v > 0))].sort((a, b) => a - b);
}

/** 237 → 250, 18 → 20, 3.4 → 3; `exact` keeps the remainder as it is. */
function roundNicely(n: number, exact = false): number {
  if (exact) return Math.round(n * 10) / 10;
  if (n >= 100) return Math.round(n / 50) * 50;
  if (n >= 10) return Math.round(n / 5) * 5;
  return Math.max(1, Math.round(n));
}
