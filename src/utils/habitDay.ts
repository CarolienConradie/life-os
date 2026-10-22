import type { Habit, ISODateString } from '@/types';

import { addDays, daysBetween, todayISO } from './date.ts';
import { habitStart } from './habitLife.ts';
import { isPausedOn } from './habitPause.ts';
import { habitAsOf } from './habitSchedule.ts';
import {
  type HabitSpan,
  isHabitDueOn,
  isPeriodComplete,
  isSpanCadence,
  periodCompletions,
  skipOn,
  spanOf,
  weekStartISO,
} from './streak.ts';

/**
 * Which habits a day holds, and what became of each — the one answer every
 * surface reads.
 *
 * The Habits screen used to list every active habit on every day, while the
 * Dashboard and Up next filtered by schedule. On a Tuesday the Habits screen
 * led with a Monday–Wednesday–Friday habit and said "4 of 7"; the Dashboard,
 * for the same day, said "4 of 6". Two answers to "what is mine to do today"
 * is one too many, so both now ask this.
 *
 * The count is `done` out of `due − skipped`, with the skips named beside it
 * rather than folded in: a habit set aside on purpose is neither a miss nor a
 * success, and leaving it in the denominator made the day look worse than it
 * was while removing it silently made the day look smaller.
 */

/**
 * Whether the habit's own schedule, and its age, put it on `date`.
 *
 * A habit cannot be due before it existed — the same refusal Analytics makes —
 * so a habit made on Friday is not "missed" on the Wednesday before when you
 * look back along the day strip. Archived habits are not this function's
 * business: their past was scheduled, and the detail screen still reads it.
 */
export function isScheduledOn(habit: Habit, date: ISODateString): boolean {
  return habitStart(habit) <= date && isHabitDueOn(habit, date);
}

export interface HabitDay {
  /** Active and scheduled that day, skipped ones included. */
  due: Habit[];
  /** Active, existing, and not scheduled that day. Still loggable; never counted. */
  notDue: Habit[];
  /** Due, with a skip of either kind recorded. Out of both halves of the count. */
  skipped: Habit[];
  /** Due, not skipped, target met. */
  done: Habit[];
  /** Due, not skipped, not yet done. */
  open: Habit[];
  /** Paused that day: off the schedule, out of the count, still loggable. */
  paused: Habit[];
  /** Being broken, not built: never due, never counted. See `habitQuit`. */
  quit: Habit[];
  /** A challenge past its last day: owed nothing more, kept for its result. */
  ended: Habit[];
}

export function habitsForDay(habits: Habit[], date: ISODateString): HabitDay {
  const day: HabitDay = {
    due: [],
    notDue: [],
    skipped: [],
    done: [],
    open: [],
    paused: [],
    quit: [],
    ended: [],
  };
  for (const habit of habits) {
    if (habit.archived || habitStart(habit) > date) continue;
    if (habit.endDate && date > habit.endDate) {
      day.ended.push(habit);
      continue;
    }
    if (habit.kind === 'quit') {
      day.quit.push(habit);
      continue;
    }
    if (isPausedOn(habit, date)) {
      day.paused.push(habit);
      continue;
    }
    if (!isHabitDueOn(habit, date)) {
      day.notDue.push(habit);
      continue;
    }
    day.due.push(habit);
    if (skipOn(habit, date)) day.skipped.push(habit);
    else if (isPeriodComplete(habit, date)) day.done.push(habit);
    else day.open.push(habit);
  }
  return day;
}

/** Habits still to do on `date` — due, not done, not set aside — the number
 *  on the app icon. Quit, paused and finished habits owe nothing. */
export function openCount(habits: Habit[], date: ISODateString): number {
  const c = dayCount(habitsForDay(habits, date));
  return Math.max(0, c.of - c.done);
}

/** "4 of 6", with the skips named: the shape every surface prints. */
export function dayCount(day: HabitDay): { done: number; of: number; skipped: number } {
  return {
    done: day.done.length,
    of: day.due.length - day.skipped.length,
    skipped: day.skipped.length,
  };
}

/**
 * This week so far, in the habit's own terms: of the days it is scheduled on
 * this Mon–Sun week, how many were done. A Monday–Wednesday–Friday habit kept
 * on all three is "3 of 3", not "3/7". Skipped days leave the count, as they do
 * on the day itself. A weekly habit counts its sessions against its target.
 *
 * `due` covers the whole week, including days still ahead — "1 of 3 this week"
 * on a Tuesday is the honest reading of a habit with two sessions to come.
 */
export function weekProgress(habit: Habit, date: ISODateString): { done: number; due: number } {
  const start = weekStartISO(date);
  // A span habit's own span, not the calendar week: its target is across it.
  const progress = spanProgress(habit, date);
  if (progress) return { done: Math.min(progress.done, progress.target), due: progress.target };
  let done = 0;
  let due = 0;
  for (let i = 0; i < 7; i += 1) {
    const day = addDays(start, i);
    if (!isScheduledOn(habit, day) || skipOn(habit, day)) continue;
    due += 1;
    if (isPeriodComplete(habit, day)) done += 1;
  }
  return { done, due };
}

export interface SpanProgress {
  span: HabitSpan;
  done: number;
  target: number;
  /** Days left in the span, today included; null when the span is not the
   *  current one. */
  daysLeft: number | null;
}

/**
 * Where a span habit stands in the span containing `date` — the arithmetic
 * behind "1 of 3 this month · 12 days left". Null for a day-by-day habit.
 */
export function spanProgress(
  habit: Habit,
  date: ISODateString,
  today: ISODateString = todayISO(),
): SpanProgress | null {
  const span = spanOf(habit, date);
  if (!span) return null;
  const current = span.start <= today && today <= span.end;
  return {
    span,
    done: periodCompletions(habit, date),
    target: Math.max(1, habitAsOf(habit, date).targetPerPeriod),
    daysLeft: current ? daysBetween(today, span.end) + 1 : null,
  };
}

/** "this week", "this month", "these 10 days" — or "that …" for a span that
 *  is over. Empty for a day-by-day habit. */
export function spanWord(habit: Habit, current = true): string {
  const h = habitAsOf(habit, todayISO());
  if (!isSpanCadence(h.cadence)) return '';
  if (h.cadence === 'weekly') return current ? 'this week' : 'that week';
  if (h.cadence === 'perMonth') return current ? 'this month' : 'that month';
  const n = h.intervalDays ?? 7;
  return current ? `these ${n} days` : `those ${n} days`;
}

/**
 * The span in a phrase: "1 of 3 this month · 12 days left", "Done this week",
 * "2 of 3 that week". Plain arithmetic, and nothing about whether that is
 * enough: a pace is what you make of it.
 */
export function paceLabel(
  habit: Habit,
  date: ISODateString,
  today: ISODateString = todayISO(),
): string {
  const p = spanProgress(habit, date, today);
  if (!p) return '';
  const word = spanWord(habit, p.daysLeft !== null);
  const unit = habit.unit ? ` ${habit.unit}` : '';
  if (p.done >= p.target) {
    return p.target > 1 ? `${p.target} of ${p.target}${unit} ${word} — done` : `Done ${word}`;
  }
  const left =
    p.daysLeft === null ? '' : ` · ${p.daysLeft} ${p.daysLeft === 1 ? 'day' : 'days'} left`;
  return `${p.done} of ${p.target}${unit} ${word}${left}`;
}
