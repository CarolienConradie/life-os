/**
 * Interval maths for the timeline's day-load summary: what is occupied, what is
 * free, and how much of the day is left. React-free and store-free, so the gap
 * arithmetic is trivial to unit-test — the same discipline as `dayTimeline.ts`.
 *
 * This file used to be `autoSchedule.ts` and also held a greedy first-fit
 * placer behind the timeline's "Fill day" button. That button was removed, and
 * a scheduler nothing calls is a scheduler nobody maintains, so it went with
 * it. What is left is the half the free-time read-out still depends on — hence
 * the rename: the file now says what it does.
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
