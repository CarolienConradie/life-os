import type { ISODateString, Task } from '@/types';

import { todayISO } from './date.ts';
import { isRecurring, logForDate, occursOn, resolveOccurrence } from './recurrence.ts';
import { bucketTasksForDay, occurrenceOnDay } from './taskDay.ts';

/**
 * Pure layout engine for the time-block day view. Given the task list and a
 * date, it returns the tasks that belong on that day split into positioned
 * timeline blocks (those with a time) and an unscheduled tray (those without),
 * with overlapping blocks assigned side-by-side lanes.
 *
 * React-free and store-free, so the placement + lane maths are trivial to
 * unit-test — the same discipline as `agenda.ts` and `taskViews.ts`.
 */

/** A task with a time-of-day but no estimate occupies this many minutes. */
export const DEFAULT_BLOCK_MINUTES = 30;
/** Blocks never render shorter than this, so a 5-minute task stays tappable. */
export const MIN_BLOCK_MINUTES = 20;

export interface TimelineBlock {
  key: string;
  task: Task;
  /** The occurrence the block is — for a repeating task owed from an earlier
   *  day, that day. An edit to "only this one" is written against it. */
  occurrenceDate: ISODateString;
  /** Minutes from midnight where the block starts (from the task's due time). */
  startMinutes: number;
  /** Estimate, or the default — the block's true length (not the render floor). */
  durationMinutes: number;
  /** Column index within an overlap cluster, and how many columns that cluster has. */
  lane: number;
  laneCount: number;
  completed: boolean;
}

/** A task on the day with no time-of-day yet, and the occurrence it is. */
export interface UnscheduledTask {
  task: Task;
  occurrenceDate: ISODateString;
}

export interface DayTimeline {
  blocks: TimelineBlock[];
  /** Tasks that belong to this day but have no time-of-day. */
  unscheduled: UnscheduledTask[];
}

/** Parse 'HH:mm' to minutes from midnight, or null if malformed. */
export function minutesOfDay(time?: string): number | null {
  if (!time) return null;
  const [h, m] = time.split(':');
  const hour = Number.parseInt(h ?? '', 10);
  const minute = Number.parseInt(m ?? '', 10);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return null;
  return hour * 60 + minute;
}

/** Minutes from midnight → 'HH:mm'. */
export function timeOfMinutes(minutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export interface DayTask {
  task: Task;
  occurrenceDate: ISODateString;
  completed: boolean;
}

/**
 * The tasks that belong on `date`, each as the occurrence it is.
 *
 * Today is the day every surface has to agree on, so it is read from the same
 * buckets as the Tasks tab, Up next and Today at a glance: everything still owed
 * (overdue included — it is today's work now) and everything done today. This
 * used to ask only "due exactly on this date", so an overdue task was on Today
 * and Up next but could not be placed on the plan, and a repeating task ticked
 * today vanished while a one-off ticked today stayed as a done block.
 *
 * Any other day is read from its schedule and its log. An occurrence set aside
 * for the day is no longer part of its plan — skipping said "not today", and
 * leaving it on the timeline just asks again. One done that day stays, as done.
 * (`missed` stays visible: it's unresolved, not dismissed.)
 *
 * `today` is the device's: the day pack (`features/today/dayPack.ts`) reads
 * a week this way on a server whose clock is not the person's.
 */
export function tasksOnDay(
  tasks: Task[],
  date: ISODateString,
  today: ISODateString = todayISO(),
): DayTask[] {
  if (date === today) {
    const { open, done } = bucketTasksForDay(tasks, date);
    const on = (task: Task, completed: boolean): DayTask => ({
      task,
      occurrenceDate: occurrenceOnDay(task, date) ?? date,
      completed,
    });
    return [...open.map((t) => on(t, false)), ...done.map((t) => on(t, true))];
  }
  return tasks.flatMap((task): DayTask[] => {
    if (isRecurring(task.recurrence)) {
      const status = logForDate(task, date)?.status;
      if (status === 'completed') return [{ task, occurrenceDate: date, completed: true }];
      if (status === 'skipped' || !occursOn(task, date)) return [];
      return [{ task, occurrenceDate: date, completed: false }];
    }
    // A one-off is on its due day, and on the day it's planned for (0065).
    if (task.dueDate !== date && task.plannedOn !== date) return [];
    return [{ task, occurrenceDate: date, completed: !!task.completed }];
  });
}

/**
 * Assign each block the lowest free lane, computing per-cluster lane counts so a
 * group of mutually-overlapping blocks renders as equal-width side-by-side
 * columns. A new cluster begins as soon as a block starts at/after everything
 * seen so far has ended.
 */
function assignLanes(blocks: TimelineBlock[]): void {
  const sorted = [...blocks].sort(
    (a, b) => a.startMinutes - b.startMinutes || b.durationMinutes - a.durationMinutes,
  );
  let cluster: TimelineBlock[] = [];
  let clusterEnd = -1;
  let laneEnds: number[] = [];

  const flush = () => {
    const count = laneEnds.length;
    for (const b of cluster) b.laneCount = count;
    cluster = [];
    laneEnds = [];
  };

  for (const b of sorted) {
    if (b.startMinutes >= clusterEnd) {
      flush();
      clusterEnd = -1;
    }
    let lane = laneEnds.findIndex((end) => end <= b.startMinutes);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = b.startMinutes + b.durationMinutes;
    b.lane = lane;
    cluster.push(b);
    clusterEnd = Math.max(clusterEnd, b.startMinutes + b.durationMinutes);
  }
  flush();
}

export function buildDayTimeline(tasks: Task[], date: ISODateString): DayTimeline {
  const blocks: TimelineBlock[] = [];
  const unscheduled: UnscheduledTask[] = [];

  for (const { task: series, occurrenceDate, completed } of tasksOnDay(tasks, date)) {
    // Read each task *as it applies on this day*, so a single occurrence moved
    // to a different time sits where it was dragged rather than snapping back
    // to the series' time.
    const task = resolveOccurrence(series, occurrenceDate);
    const start = minutesOfDay(task.dueTime);
    if (start === null) {
      // A finished task with no time isn't something to place — keep it out of
      // the "needs scheduling" tray. (Timed completed tasks still render as a
      // done block, below.)
      if (!completed) unscheduled.push({ task, occurrenceDate });
      continue;
    }
    blocks.push({
      key: `${task.id}-${occurrenceDate}`,
      task,
      occurrenceDate,
      startMinutes: start,
      durationMinutes: task.estimateMinutes ?? DEFAULT_BLOCK_MINUTES,
      lane: 0,
      laneCount: 1,
      completed,
    });
  }

  assignLanes(blocks);
  return { blocks, unscheduled };
}
