import type { Habit, HabitSlip, ISODateString } from '@/types';

import { addDays, daysBetween, todayISO, toISODate } from './date';
import { habitStart } from './habitLife';

/**
 * Quit habits: the ones being broken rather than built (migration 0055).
 *
 * Everything else in the app reads "done is good, silence is a miss". For a
 * habit being broken that reading is backwards: the good day is the one with
 * nothing in it. So a quit habit logs slips, in its own `slipLog`, and is
 * never due — `isHabitDueOn` says no — which keeps it out of the day's count,
 * the streak, the rates, the research export and the reminders in one place.
 *
 * And the honest word is *recorded*. A day with no slip logged is a day with
 * none recorded, not a day proven clean; the wording says so everywhere.
 */

export function isQuitHabit(habit: Pick<Habit, 'kind'>): boolean {
  return habit.kind === 'quit';
}

/** Slips logged on `date`. */
export function slipsOn(habit: Pick<Habit, 'slipLog'>, date: ISODateString): number {
  let n = 0;
  for (const s of habit.slipLog ?? []) if (s.date === date) n += 1;
  return n;
}

/** Whether `date` went past the allowance — any slip, when there is none. */
export function isOverOn(
  habit: Pick<Habit, 'slipLog' | 'allowance'>,
  date: ISODateString,
): boolean {
  return slipsOn(habit, date) > (habit.allowance ?? 0);
}

/** The days that went past the allowance, oldest first, up to `today`. */
function overDays(habit: Habit, today: ISODateString): ISODateString[] {
  const days = [...new Set((habit.slipLog ?? []).map((s) => s.date))]
    .filter((d) => d <= today)
    .sort();
  return days.filter((d) => isOverOn(habit, d));
}

export interface QuitRun {
  /** Days since the last day over the allowance, or since the habit began. */
  days: number;
  /** That day, or null when there has been none. */
  since: ISODateString | null;
  /** The highest that count has ever been, today's included. */
  best: number;
}

/**
 * The counter on a quit habit, by calendar day: a slip yesterday is "1 day",
 * one today is "0". `best` is the highest the counter has ever shown — the
 * morning of each day a slip later came, and today.
 */
export function quitRun(habit: Habit, asOf: ISODateString = todayISO()): QuitRun {
  // A finished challenge's counter stops on its last day.
  const today = habit.endDate && habit.endDate < asOf ? habit.endDate : asOf;
  const born = habitStart(habit);
  const over = overDays(habit, today);
  let best = 0;
  let prev = born;
  for (const d of over) {
    best = Math.max(best, daysBetween(prev, d));
    prev = d;
  }
  const days = Math.max(0, daysBetween(prev, today));
  return { days, since: over.length > 0 ? prev : null, best: Math.max(best, days) };
}

/** Slips logged, and days over the allowance, within the last `n` days. */
export function slipsWithin(
  habit: Habit,
  n: number,
  today: ISODateString = todayISO(),
): { slips: number; overDays: number; days: number } {
  const born = habitStart(habit);
  const start = addDays(today, -(n - 1));
  const from = start > born ? start : born;
  const slips = (habit.slipLog ?? []).filter((s) => s.date >= from && s.date <= today);
  const days = new Set(slips.map((s) => s.date));
  return {
    slips: slips.length,
    overDays: [...days].filter((d) => isOverOn(habit, d)).length,
    days: Math.max(0, daysBetween(from, today) + 1),
  };
}

/** The patch that logs a slip on `date`. The moment is kept only for today:
 *  a slip added to an earlier day has no honest time. */
export function logSlip(
  habit: Pick<Habit, 'slipLog'>,
  date: ISODateString,
  now: Date = new Date(),
): Pick<Habit, 'slipLog'> {
  const slip: HabitSlip = { date, at: date === toISODate(now) ? now.toISOString() : null };
  return { slipLog: [...(habit.slipLog ?? []), slip] };
}

/** The patch that takes the last slip off `date`, or nothing when it has none. */
export function removeLastSlip(
  habit: Pick<Habit, 'slipLog'>,
  date: ISODateString,
): Pick<Habit, 'slipLog'> | null {
  const log = habit.slipLog ?? [];
  const i = log.map((s) => s.date).lastIndexOf(date);
  if (i < 0) return null;
  return { slipLog: [...log.slice(0, i), ...log.slice(i + 1)] };
}

/** "None allowed", "1 a day allowed". */
export function allowanceLabel(allowance: number | undefined): string {
  return allowance && allowance > 0 ? `${allowance} a day allowed` : 'None allowed';
}

/** "1 slip", "3 slips". */
export function slipsWord(n: number): string {
  return `${n} ${n === 1 ? 'slip' : 'slips'}`;
}

/** "0 days", "1 day", "12 days". */
export function daysWord(n: number): string {
  return `${n} ${n === 1 ? 'day' : 'days'}`;
}
