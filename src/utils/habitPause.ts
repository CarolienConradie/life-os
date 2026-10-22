import type { Habit, HabitPause, HabitPauseReason, ISODateString } from '@/types';

import { addDays, todayISO } from './date.ts';

/**
 * Pausing a habit: a stretch it is off its schedule (migration 0053).
 *
 * `isHabitDueOn` asks `isPausedOn` first, so a paused day is not due anywhere —
 * the day's list, the streak, the reminders, every rate and Analytics — from
 * that one check. The pause itself is kept rather than turned into skips, so a
 * holiday reads as a holiday and not as a fortnight of decisions.
 */

export function isPausedOn(habit: Pick<Habit, 'pauses'>, date: ISODateString): boolean {
  return (habit.pauses ?? []).some((p) => p.from <= date && (p.until === null || date <= p.until));
}

/** The pause covering `date`, or the next one to start after it. */
export function pauseAround(
  habit: Pick<Habit, 'pauses'>,
  date: ISODateString = todayISO(),
): HabitPause | null {
  const pauses = habit.pauses ?? [];
  const now = pauses.find((p) => p.from <= date && (p.until === null || date <= p.until));
  if (now) return now;
  return (
    [...pauses].filter((p) => p.from > date).sort((a, b) => a.from.localeCompare(b.from))[0] ?? null
  );
}

/** The patch that pauses a habit from `from` to `until` (inclusive; null =
 *  until resumed). A pause overlapping one already there replaces it rather
 *  than stacking a second over the same days. */
export function addPause(
  habit: Pick<Habit, 'pauses'>,
  from: ISODateString,
  until: ISODateString | null,
  reason?: HabitPauseReason,
  now: Date = new Date(),
): Pick<Habit, 'pauses'> {
  const overlaps = (p: HabitPause) =>
    (until === null || p.from <= until) && (p.until === null || from <= p.until);
  return {
    pauses: [
      ...(habit.pauses ?? []).filter((p) => !overlaps(p)),
      { from, until, ...(reason && { reason }), createdAt: now.toISOString() },
    ],
  };
}

/**
 * The patch that resumes a habit today. A pause already under way ends
 * yesterday — the days it covered stay paused, because they were — and one
 * that has not started yet is dropped. Earlier pauses are history and stay.
 */
export function resumeToday(
  habit: Pick<Habit, 'pauses'>,
  today: ISODateString = todayISO(),
): Pick<Habit, 'pauses'> {
  const yesterday = addDays(today, -1);
  const pauses = (habit.pauses ?? []).flatMap((p) => {
    if (p.from >= today) return [];
    if (p.until === null || p.until >= today) return [{ ...p, until: yesterday }];
    return [p];
  });
  return { pauses };
}

/** Days within [from, to] the habit was paused. */
export function pausedDaysBetween(
  habit: Pick<Habit, 'pauses'>,
  from: ISODateString,
  to: ISODateString,
): number {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (isPausedOn(habit, d)) n += 1;
  return n;
}

const REASON_WORDS: Record<HabitPauseReason, string> = {
  holiday: 'holiday',
  ill: 'ill',
  break: 'a break',
  other: 'paused',
};

/** "Paused until 27 Oct · holiday", "Paused until you resume". */
export function pauseLabel(pause: HabitPause, formatDay: (d: ISODateString) => string): string {
  const until = pause.until ? `until ${formatDay(pause.until)}` : 'until you resume';
  const reason = pause.reason && pause.reason !== 'other' ? ` · ${REASON_WORDS[pause.reason]}` : '';
  return `Paused ${until}${reason}`;
}
