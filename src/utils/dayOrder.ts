import type { Habit, Task } from '@/types';

import { timeSortKey } from './dayParts';
import { isPeriodComplete, skipOn } from './streak';

/**
 * Shared "order a day's list" comparators.
 *
 * Up Next was the only surface that read in time order; the Today cards and the
 * Tasks/Habits tabs each had their own ad-hoc sort, so the same day could read
 * in three different orders. These put every list on one rule:
 *
 *   1. anything still open, before anything already handled
 *   2. within each group, earliest scheduled time first
 *   3. untimed items after timed ones ("anytime" work has no slot to claim)
 *   4. ties broken by title, so the order is stable rather than insertion-order
 *
 * "Handled" deliberately covers skipped as well as done: a habit you've excused
 * yourself from is settled, and leaving it inline among the open ones keeps
 * asking a question you've already answered.
 */
function byTimeThenTitle(
  aTime: string | undefined,
  bTime: string | undefined,
  aTitle: string,
  bTitle: string,
): number {
  const at = timeSortKey(aTime);
  const bt = timeSortKey(bTime);
  if (at && bt && at !== bt) return at < bt ? -1 : 1;
  if (at && !bt) return -1;
  if (!at && bt) return 1;
  return aTitle.localeCompare(bTitle);
}

/** Sorts tasks for a day: open first, then by due time, then title. */
export function compareTasksForDay(
  a: Task,
  b: Task,
  isDone: (t: Task) => boolean,
  /** Local today. Required for overdue tasks to lead; omit for time-only order. */
  today?: string,
): number {
  const ad = isDone(a);
  const bd = isDone(b);
  if (ad !== bd) return ad ? 1 : -1;

  // Overdue leads everything still open. A task due 09:00 today is not more
  // urgent than one that was due last Tuesday, but pure time-of-day ordering
  // says it is — an overdue item's own due *time* is the wrong thing to rank it
  // by once its due *date* has passed.
  if (today) {
    const overdue = (t: Task) => (!isDone(t) && t.dueDate && t.dueDate < today ? t.dueDate : null);
    const ao = overdue(a);
    const bo = overdue(b);
    if (!!ao !== !!bo) return ao ? -1 : 1;
    // Both overdue: oldest first — the longer it has been waiting, the worse.
    if (ao && bo && ao !== bo) return ao < bo ? -1 : 1;
  }

  return byTimeThenTitle(a.dueTime, b.dueTime, a.title, b.title);
}

/** The part of the day a habit belongs to, from its time — the sections the
 *  Habits tab groups by. No time is "anytime", which sorts last. */
export type HabitDayPart = 'morning' | 'afternoon' | 'evening' | 'anytime';

export const HABIT_DAY_PARTS: { id: HabitDayPart; label: string }[] = [
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'evening', label: 'Evening' },
  { id: 'anytime', label: 'Anytime' },
];

/** Before noon is morning, before five is afternoon, the rest is evening. */
export function habitDayPart(habit: Pick<Habit, 'reminderTime'>): HabitDayPart {
  const time = habit.reminderTime;
  if (!time) return 'anytime';
  if (time === 'morning' || time === 'afternoon' || time === 'evening') return time;
  const hour = Number(time.slice(0, 2));
  if (!Number.isFinite(hour)) return 'anytime';
  return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
}

const PART_ORDER: Record<HabitDayPart, number> = {
  morning: 0,
  afternoon: 1,
  evening: 2,
  anytime: 3,
};

/**
 * The order a habit sits in, ignoring whether it is done: its part of the
 * day, then where the user placed it, then its time, then its name. What the
 * Reorder view shows, and what `compareHabitsForDay` falls back to once the
 * open/handled split is settled.
 *
 * A placed habit sorts ahead of an unplaced one in the same part of the day;
 * an unplaced one keeps the old time-then-name order, so nothing moves until
 * the user moves it.
 */
export function compareHabitsByPlace(a: Habit, b: Habit): number {
  const part = PART_ORDER[habitDayPart(a)] - PART_ORDER[habitDayPart(b)];
  if (part !== 0) return part;
  const ai = a.sortIndex ?? Number.MAX_SAFE_INTEGER;
  const bi = b.sortIndex ?? Number.MAX_SAFE_INTEGER;
  if (ai !== bi) return ai - bi;
  return byTimeThenTitle(a.reminderTime, b.reminderTime, a.name, b.name);
}

/**
 * Sorts habits for a day: open first, then by part of the day, the user's
 * own order, time and name. Completed *and* skipped both count as handled and
 * sink to the bottom.
 */
export function compareHabitsForDay(
  a: Habit,
  b: Habit,
  date: string,
  /**
   * Ids to sort as though they were still unhandled.
   *
   * A habit sinks to the bottom the instant it is logged, which yanks the row
   * away before its control has finished animating — the tap reads as the row
   * escaping rather than as completion. Holding the id here (see `useLinger`)
   * keeps it in place for a beat so the check lands where the finger is, then
   * lets it sink.
   */
  hold?: ReadonlySet<string>,
): number {
  const handled = (h: Habit) =>
    !hold?.has(h.id) && (isPeriodComplete(h, date) || !!skipOn(h, date));
  const ah = handled(a);
  const bh = handled(b);
  if (ah !== bh) return ah ? 1 : -1;
  return compareHabitsByPlace(a, b);
}
