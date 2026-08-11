/**
 * Pure helpers for the timeline's "fill my day" auto-scheduler and its day-load
 * summary. React-free and store-free, so the gap maths and greedy placement are
 * trivial to unit-test — the same discipline as `dayTimeline.ts`.
 *
 * All times are minutes-from-midnight.
 */

export interface Interval {
  start: number;
  end: number;
}

/** Merge overlapping or touching intervals into a sorted, disjoint set. */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals.filter((i) => i.end > i.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv.start <= last.end) last.end = Math.max(last.end, iv.end);
    else out.push({ ...iv });
  }
  return out;
}

/** The free gaps inside [windowStart, windowEnd] not covered by `occupied`. */
export function freeGaps(occupied: Interval[], windowStart: number, windowEnd: number): Interval[] {
  if (windowEnd <= windowStart) return [];
  const merged = mergeIntervals(occupied);
  const gaps: Interval[] = [];
  let cursor = windowStart;
  for (const iv of merged) {
    if (iv.end <= windowStart || iv.start >= windowEnd) continue;
    const s = Math.max(iv.start, windowStart);
    if (s > cursor) gaps.push({ start: cursor, end: s });
    cursor = Math.max(cursor, Math.min(iv.end, windowEnd));
  }
  if (cursor < windowEnd) gaps.push({ start: cursor, end: windowEnd });
  return gaps;
}

/** Total free minutes inside the window. */
export function freeMinutes(occupied: Interval[], windowStart: number, windowEnd: number): number {
  return freeGaps(occupied, windowStart, windowEnd).reduce((s, g) => s + (g.end - g.start), 0);
}

export interface ScheduleItem {
  id: string;
  durationMinutes: number;
}

export interface Placement {
  id: string;
  startMinutes: number;
}

/**
 * Greedy first-fit: place each item, in the order given, into the earliest gap
 * that can hold it, then shrink that gap. Items that fit nowhere are omitted
 * (they stay unscheduled). Caller decides the priority order of `items`.
 */
export function autoSchedule(
  items: ScheduleItem[],
  occupied: Interval[],
  windowStart: number,
  windowEnd: number,
): Placement[] {
  const gaps = freeGaps(occupied, windowStart, windowEnd);
  const placements: Placement[] = [];
  for (const item of items) {
    const dur = Math.max(1, item.durationMinutes);
    for (const gap of gaps) {
      if (gap.end - gap.start >= dur) {
        placements.push({ id: item.id, startMinutes: gap.start });
        gap.start += dur;
        break;
      }
    }
  }
  return placements;
}
