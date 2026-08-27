import { LEGACY_MOOD_SCALE, MOOD_SCALE_MAX } from '@/constants/mood';
import type { DailyStateCheckIn, ISODateString, MoodCheckIn } from '@/types';

import { addDays, todayISO } from '../date';

/**
 * Mood as a daily series, pooled across every surface that asks for it.
 *
 * The morning ritual, the quick check-in and the evening ritual all ask about
 * mood on a 1–10 scale, so they are one series. A day with several answers is
 * their mean — a summary of the day, not a claim about any one moment. (For
 * *within-day* movement, see `buildDayShape`; that is the view this one
 * deliberately collapses.)
 *
 * ── Why there are two series and not one ────────────────────────────────────
 *
 * Quick check-ins recorded before the scale change are 1–5 and are returned
 * separately, never merged. A 4 meant "good" on the old scale and "below
 * middling" on the new one, and doubling the old values would produce a series
 * that can only land on even numbers — coarser and more volatile than what was
 * actually recorded. Two series on two axes keeps both readable and invents
 * nothing.
 */

export interface MoodSeriesInput {
  checkIns: MoodCheckIn[];
  state: DailyStateCheckIn[];
}

export interface MoodSeries {
  dates: ISODateString[];
  /** Sparse axis labels — first, middle, last. */
  labels: string[];
  /** Daily means on the current 1–10 scale. Null on days with no answer. */
  values: (number | null)[];
  /** Daily means on the retired 1–5 check-in scale. */
  legacyValues: (number | null)[];
  avg: number | null;
  legacyAvg: number | null;
  /** Days contributing, not answers — the series is one point per day. */
  count: number;
  legacyCount: number;
}

interface Bucket {
  sum: number;
  count: number;
}

function meanOf(map: Map<ISODateString, Bucket>, dates: ISODateString[]): (number | null)[] {
  return dates.map((date) => {
    const b = map.get(date);
    return b ? b.sum / b.count : null;
  });
}

function average(values: (number | null)[]): { avg: number | null; count: number } {
  const rated = values.filter((v): v is number => v != null);
  if (rated.length === 0) return { avg: null, count: 0 };
  return { avg: rated.reduce((a, b) => a + b, 0) / rated.length, count: rated.length };
}

export interface MoodSeriesOptions {
  /** Earliest day to include. Null (or omitted) means "everything recorded". */
  cutoff?: ISODateString | null;
  today?: ISODateString;
  /** Cap so a multi-year history stays legible. */
  maxDays?: number;
}

export function buildMoodSeries(
  input: MoodSeriesInput,
  { cutoff = null, today = todayISO(), maxDays = 365 }: MoodSeriesOptions = {},
): MoodSeries {
  const current = new Map<ISODateString, Bucket>();
  const legacy = new Map<ISODateString, Bucket>();

  const add = (map: Map<ISODateString, Bucket>, date: ISODateString, mood: number) => {
    const b = map.get(date) ?? { sum: 0, count: 0 };
    map.set(date, { sum: b.sum + mood, count: b.count + 1 });
  };

  for (const c of input.checkIns) {
    // A row with no scale predates the change, so it is 1–5 — never the
    // current scale by default.
    const scale = c.moodScale ?? LEGACY_MOOD_SCALE;
    add(scale === MOOD_SCALE_MAX ? current : legacy, c.date, c.mood);
  }
  for (const e of input.state) {
    if (e.mood != null) add(current, e.eventDate, e.mood);
  }

  const recorded = [...current.keys(), ...legacy.keys()].sort();
  const earliest = recorded[0] ?? today;
  let start = cutoff ?? earliest;
  const oldestShown = addDays(today, -maxDays);
  if (start < oldestShown) start = oldestShown;

  const dates: ISODateString[] = [];
  for (let d = start; d <= today; d = addDays(d, 1)) dates.push(d);

  const values = meanOf(current, dates);
  const legacyValues = meanOf(legacy, dates);
  const labels = dates.map((date, i) =>
    i === 0 || i === dates.length - 1 || i === Math.floor(dates.length / 2)
      ? date.slice(5).replace('-', '/')
      : '',
  );

  const cur = average(values);
  const leg = average(legacyValues);

  return {
    dates,
    labels,
    values,
    legacyValues,
    avg: cur.avg,
    legacyAvg: leg.avg,
    count: cur.count,
    legacyCount: leg.count,
  };
}
