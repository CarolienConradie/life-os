import type { DailyStateCheckIn, ISODateString, MoodCheckIn, StateSlot } from '@/types';

import { addDays, todayISO, toISODate } from '../date';

/**
 * The shape of a day: morning check-in, momentary check-ins and evening
 * check-in placed on one time-of-day axis.
 *
 * The three surfaces measure overlapping things at different moments, so
 * plotting them together is the only way to see *within-day* movement — whether
 * energy sags after lunch, whether mood recovers by evening. Every other view
 * in the app collapses a day to one number and loses exactly that.
 *
 * ── The scale problem, and why mood is handled differently ──────────────────
 *
 * `energy` and `stress` are 1–10 on both the daily state check-in and the
 * momentary mood check-in, so they share an axis honestly.
 *
 * `mood` is 1–10 on every surface since migration 0041. Check-ins written
 * before it are on a 1–5 scale and carry `moodScale: 5`; those are returned as
 * a **separate track** rather than rescaled. Multiplying 1–5 by two produces
 * values that can only land on 2/4/6/8/10, which reads as a coarser, more
 * volatile series than it is and inflates its variance — the defect that put
 * quantised values into the historical `wellness_checkins` rows. The split
 * therefore disappears on its own as the legacy rows age out of the window.
 *
 * Check-in `energy` and `stress` from before 0041 are excluded outright: they
 * were never asked, and every row holds a hardcoded 5. Plotting them would draw
 * a flat midday line that reads as a real plateau.
 */

export type DayShapeMeasure = 'mood' | 'energy' | 'stress';

export type DayShapeSource = 'morning' | 'midday' | 'evening' | 'checkin';

export interface DayShapePoint {
  /** Hours since local midnight, fractional (13.5 = 13:30). */
  hour: number;
  value: number;
  source: DayShapeSource;
  date: ISODateString;
  /**
   * True when the time is nominal rather than observed — a catch-up entry
   * answered on a later day has a `recordedAt` that says nothing about when the
   * day actually felt that way, so it is pinned to the slot's typical hour and
   * flagged rather than dropped.
   */
  approximateTime: boolean;
}

export interface DayShapeTrack {
  key: string;
  label: string;
  scaleMin: number;
  scaleMax: number;
  points: DayShapePoint[];
  /** Hourly means across the window — the typical day, not any single one. */
  buckets: {
    hour: number;
    mean: number;
    n: number;
    /**
     * Sample standard deviation inside the bucket, so a caller can say how
     * firmly the bucket's mean is located. Null below two readings, where
     * there is no spread to measure — which is not a spread of zero.
     */
    sd: number | null;
  }[];
}

export interface DayShape {
  measure: DayShapeMeasure;
  tracks: DayShapeTrack[];
  /** Distinct days contributing at least one point. */
  days: number;
  /** True when the measure's sources share one scale and one axis. */
  sharedScale: boolean;
}

/** Where a slot sits on the clock when its real time is unusable. */
const NOMINAL_HOUR: Record<StateSlot, number> = { morning: 7.5, midday: 13, evening: 21 };

/** Width of an aggregation bucket, in hours. */
const BUCKET_HOURS = 2;

function hourOf(iso: string): number {
  const d = new Date(iso);
  return d.getHours() + d.getMinutes() / 60;
}

/**
 * When a state check-in should be placed on the clock.
 *
 * `recordedAt` is the real answer time and is the right x-position — but only
 * when the entry describes the day it was written on. A catch-up entry answered
 * at 09:00 about the previous evening would otherwise draw an "evening" point in
 * the morning.
 */
function placeState(entry: DailyStateCheckIn): { hour: number; approximateTime: boolean } {
  const slot = entry.slot;
  if (!entry.recordedAt) return { hour: NOMINAL_HOUR[slot], approximateTime: true };
  const sameDay = toISODate(new Date(entry.recordedAt)) === entry.eventDate;
  return sameDay
    ? { hour: hourOf(entry.recordedAt), approximateTime: false }
    : { hour: NOMINAL_HOUR[slot], approximateTime: true };
}

function bucketise(points: DayShapePoint[]): DayShapeTrack['buckets'] {
  const grouped = new Map<number, number[]>();
  for (const p of points) {
    const bucket = Math.floor(p.hour / BUCKET_HOURS) * BUCKET_HOURS + BUCKET_HOURS / 2;
    const cur = grouped.get(bucket);
    if (cur) cur.push(p.value);
    else grouped.set(bucket, [p.value]);
  }
  return [...grouped.entries()]
    .map(([hour, values]) => {
      const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
      const sd =
        values.length < 2
          ? null
          : Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1));
      return { hour, mean, n: values.length, sd };
    })
    .sort((a, b) => a.hour - b.hour);
}

export interface DayShapeInput {
  state: DailyStateCheckIn[];
  moods: MoodCheckIn[];
}

/**
 * Build the day-shape for one measure over the last `days` days.
 *
 * Returns one track when the sources share a scale (energy, stress) and two
 * when they do not (mood).
 */
export function buildDayShape(
  input: DayShapeInput,
  measure: DayShapeMeasure,
  days: number,
  today: ISODateString = todayISO(),
): DayShape {
  const from = addDays(today, -(days - 1));
  const inWindow = (date: string) => date >= from && date <= today;

  const slotPoints: DayShapePoint[] = [];
  for (const entry of input.state) {
    if (!inWindow(entry.eventDate)) continue;
    const value = entry[measure];
    if (value == null) continue;
    const { hour, approximateTime } = placeState(entry);
    slotPoints.push({ hour, value, source: entry.slot, date: entry.eventDate, approximateTime });
  }

  const checkinPoints: DayShapePoint[] = [];
  const legacyMoodPoints: DayShapePoint[] = [];
  for (const m of input.moods) {
    if (!inWindow(m.date)) continue;
    const legacy = (m.moodScale ?? 5) !== 10;
    // Energy and stress predating 0041 are a hardcoded 5, never an answer.
    if (measure !== 'mood' && legacy) continue;
    const value = m[measure];
    if (value == null) continue;
    const point: DayShapePoint = {
      hour: hourOf(m.timestamp),
      value,
      source: 'checkin',
      date: m.date,
      approximateTime: false,
    };
    if (measure === 'mood' && legacy) legacyMoodPoints.push(point);
    else checkinPoints.push(point);
  }

  const dates = new Set([...slotPoints, ...checkinPoints, ...legacyMoodPoints].map((p) => p.date));

  const all = [...slotPoints, ...checkinPoints].sort((a, b) => a.hour - b.hour);
  const label =
    measure === 'energy' ? 'Energy (1–10)' : measure === 'stress' ? 'Stress (1–10)' : 'Mood (1–10)';

  const tracks: DayShapeTrack[] = [
    { key: 'all', label, scaleMin: 1, scaleMax: 10, points: all, buckets: bucketise(all) },
  ];

  // Only mood can have a legacy track, and only until those rows age out of the
  // window — at which point the chart quietly becomes a single series.
  if (legacyMoodPoints.length > 0) {
    tracks.push({
      key: 'legacy',
      label: 'Older check-ins (1–5 scale)',
      scaleMin: 1,
      scaleMax: 5,
      points: legacyMoodPoints,
      buckets: bucketise(legacyMoodPoints),
    });
  }

  return { measure, sharedScale: tracks.length === 1, days: dates.size, tracks };
}

/**
 * The morning → evening change per day, for measures on the slot scale.
 *
 * The other half of "what differs through the day": the hourly means show the
 * typical arc, this shows whether a given day rose or fell, and by how much.
 * Only days with *both* ends answered can contribute — a day missing one has no
 * delta, and treating a missing evening as "no change" would invent one.
 *
 * Deliberately the two bookends only. A midday reading sits between them and
 * belongs in the hourly arc above, not in a delta that is defined as the
 * distance from the start of the day to the end of it.
 */
/**
 * The days `slotDeltas` had to throw away, and which end they were missing.
 *
 * Same scan, counting what the filter drops. A paired-slot finding that is not
 * ready is usually waiting on half-recorded days rather than on empty ones, and
 * "12 had a morning but no evening" is a fact about the dataset's coverage —
 * the audit side of docs/ANALYTICS-PLAN.md §1 — where "record an evening" would
 * be a nudge, which §3 rule 3 bans.
 */
export function slotCoverage(
  state: DailyStateCheckIn[],
  measure: DayShapeMeasure,
  days: number,
  today: ISODateString = todayISO(),
): { both: number; morningOnly: number; eveningOnly: number } {
  const from = addDays(today, -(days - 1));
  const byDate = new Map<string, { morning?: number; evening?: number }>();

  for (const entry of state) {
    if (entry.eventDate < from || entry.eventDate > today) continue;
    if (entry.slot !== 'morning' && entry.slot !== 'evening') continue;
    const value = entry[measure];
    if (value == null) continue;
    const cur = byDate.get(entry.eventDate) ?? {};
    cur[entry.slot] = value;
    byDate.set(entry.eventDate, cur);
  }

  let both = 0;
  let morningOnly = 0;
  let eveningOnly = 0;
  for (const v of byDate.values()) {
    const m = v.morning != null;
    const e = v.evening != null;
    if (m && e) both++;
    else if (m) morningOnly++;
    else if (e) eveningOnly++;
  }
  return { both, morningOnly, eveningOnly };
}

export function slotDeltas(
  state: DailyStateCheckIn[],
  measure: DayShapeMeasure,
  days: number,
  today: ISODateString = todayISO(),
): { date: ISODateString; morning: number; evening: number; delta: number }[] {
  const from = addDays(today, -(days - 1));
  const byDate = new Map<string, { morning?: number; evening?: number }>();

  for (const entry of state) {
    if (entry.eventDate < from || entry.eventDate > today) continue;
    if (entry.slot !== 'morning' && entry.slot !== 'evening') continue;
    const value = entry[measure];
    if (value == null) continue;
    const cur = byDate.get(entry.eventDate) ?? {};
    cur[entry.slot] = value;
    byDate.set(entry.eventDate, cur);
  }

  return [...byDate.entries()]
    .filter(([, v]) => v.morning != null && v.evening != null)
    .map(([date, v]) => ({
      date,
      morning: v.morning!,
      evening: v.evening!,
      delta: v.evening! - v.morning!,
    }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}
