import type { ISODateString, Task } from '@/types';

import { isRecurring, logForDate, occursOn, resolveOccurrence } from './recurrence';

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
  /** Minutes from midnight where the block starts (from the task's due time). */
  startMinutes: number;
  /** Estimate, or the default — the block's true length (not the render floor). */
  durationMinutes: number;
  /** Column index within an overlap cluster, and how many columns that cluster has. */
  lane: number;
  laneCount: number;
  completed: boolean;
}

export interface DayTimeline {
  blocks: TimelineBlock[];
  /** Tasks that belong to this day but have no time-of-day. */
  unscheduled: Task[];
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

/**
 * Does this task belong on `date` at all (scheduled or not)?
 *
 * A recurring occurrence that has been *resolved* for the day — completed or
 * deliberately skipped — is no longer part of that day's plan. Skipping said
 * "not today"; leaving it on the timeline just asks the question again.
 * (`missed` stays visible: it's unresolved, not dismissed.)
 */
function taskOnDate(task: Task, date: ISODateString): boolean {
  if (isRecurring(task.recurrence)) {
    const status = logForDate(task, date)?.status;
    return occursOn(task, date) && status !== 'completed' && status !== 'skipped';
  }
  return task.dueDate === date;
}

function isCompletedOnDate(task: Task, date: ISODateString): boolean {
  if (isRecurring(task.recurrence)) return logForDate(task, date)?.status === 'completed';
  return !!task.completed;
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
  // Read each task *as it applies on this day*, so a single occurrence moved to
  // a different time sits where it was dragged rather than snapping back to the
  // series' time.
  const onDay = tasks.filter((t) => taskOnDate(t, date)).map((t) => resolveOccurrence(t, date));
  const blocks: TimelineBlock[] = [];
  const unscheduled: Task[] = [];

  for (const task of onDay) {
    const start = minutesOfDay(task.dueTime);
    if (start === null) {
      // A finished task with no time isn't something to place — keep it out of
      // the "needs scheduling" tray. (Timed completed tasks still render as a
      // done block, below.)
      if (!isCompletedOnDate(task, date)) unscheduled.push(task);
      continue;
    }
    blocks.push({
      key: `${task.id}-${date}`,
      task,
      startMinutes: start,
      durationMinutes: task.estimateMinutes ?? DEFAULT_BLOCK_MINUTES,
      lane: 0,
      laneCount: 1,
      completed: isCompletedOnDate(task, date),
    });
  }

  assignLanes(blocks);
  return { blocks, unscheduled };
}
