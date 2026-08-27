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
export function compareTasksForDay(a: Task, b: Task, isDone: (t: Task) => boolean): number {
  const ad = isDone(a);
  const bd = isDone(b);
  if (ad !== bd) return ad ? 1 : -1;
  return byTimeThenTitle(a.dueTime, b.dueTime, a.title, b.title);
}

/**
 * Sorts habits for a day: open first, then by scheduled time, then name.
 * Completed *and* skipped both count as handled and sink to the bottom.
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
  return byTimeThenTitle(a.reminderTime, b.reminderTime, a.name, b.name);
}
