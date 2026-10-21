import type { ISODateString, Routine, Task } from '@/types';

import { buildDayTimeline, DEFAULT_BLOCK_MINUTES, type TimelineBlock } from './dayTimeline';
import { freeMinutes, type Interval } from './intervals';
import { type RoutineBand, routineBands } from './routineBands';

/**
 * How full a day is, as the Plan tab reckons it: the time its tasks and
 * routines hold in the planning window, the free time left around them, and
 * what's on the day with no time yet. One reckoning, so the Plan tab and the
 * weekly review never disagree about the same day.
 */

export interface LoadInputs {
  blocks: Pick<TimelineBlock, 'startMinutes' | 'durationMinutes'>[];
  bands: Pick<RoutineBand, 'startMinutes' | 'durationMinutes' | 'replacedBy'>[];
  /** Estimates of what's on the day with no time yet. */
  unscheduledMinutes: number[];
  /** Minutes from midnight: the planning window, from now on today. */
  windowStart: number;
  windowEnd: number;
}

export interface Load {
  /** Free minutes in the window, around tasks with a time and routines. */
  free: number;
  /** What the untimed tasks want, by their estimates. */
  unscheduled: number;
  /** What doesn't fit: untimed work beyond the free time. */
  over: number;
}

export function loadOf({
  blocks,
  bands,
  unscheduledMinutes,
  windowStart,
  windowEnd,
}: LoadInputs): Load {
  const occupied: Interval[] = blocks.map((b) => ({
    start: b.startMinutes,
    end: b.startMinutes + b.durationMinutes,
  }));
  for (const band of bands) {
    // A replaced band is drawn but claims no time: its substitute holds the
    // slot, and counting both would book the same hour twice.
    if (band.replacedBy) continue;
    occupied.push({ start: band.startMinutes, end: band.startMinutes + band.durationMinutes });
  }
  const free = freeMinutes(occupied, windowStart, windowEnd);
  const unscheduled = unscheduledMinutes.reduce((s, m) => s + m, 0);
  return { free, unscheduled, over: Math.max(0, unscheduled - free) };
}

export interface DayLoad extends Load {
  date: ISODateString;
  /** Tasks on the day, timed or not. */
  taskCount: number;
  /** Minutes the day's tasks are planned to take, timed or not. */
  planned: number;
}

/** A day's load, from the tasks and routines on it. */
export function dayLoad(
  tasks: Task[],
  routines: Routine[],
  date: ISODateString,
  window: { start: number; end: number },
  today: ISODateString,
  nowMinutes = 0,
): DayLoad {
  const { blocks, unscheduled } = buildDayTimeline(tasks, date);
  const unscheduledMinutes = unscheduled.map(
    (u) => u.task.estimateMinutes ?? DEFAULT_BLOCK_MINUTES,
  );
  const load = loadOf({
    blocks,
    bands: routineBands(routines, date, Date.now(), today),
    unscheduledMinutes,
    // On today, only the time still ahead counts as free.
    windowStart:
      date === today ? Math.min(window.end, Math.max(window.start, nowMinutes)) : window.start,
    windowEnd: window.end,
  });
  return {
    ...load,
    date,
    taskCount: blocks.length + unscheduled.length,
    planned: blocks.reduce((s, b) => s + b.durationMinutes, 0) + load.unscheduled,
  };
}
