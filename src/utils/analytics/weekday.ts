import type { DailyStateCheckIn, ISODateString, MoodCheckIn } from '@/types';

import { addDays, todayISO } from '../date';
import { type ConfidenceInterval, separated, tQuantile95 } from './estimate';
import { EVIDENCE_GATES } from './gate';

/**
 * The day-of-week profile: what a Monday tends to look like, against a Sunday.
 *
 * Single-variable by construction — this is one measure sliced by the calendar,
 * not two things related to each other, so it stays on the right side of the
 * rule in `docs/ANALYTICS-PLAN.md` §2.
 *
 * Two thresholds, as the plan sets them: `weekdayProfile` (4 per weekday) to
 * *draw* the profile at all, and `weekdayClaim` (6 per weekday, ≈ six weeks) before
 * naming a highest or lowest day. Drawing seven bars from one observation each
 * would be seven single days wearing the costume of a pattern.
 */

export type WeekdayMeasure = 'mood' | 'energy' | 'stress';

export interface WeekdayBar {
  /** JS weekday, 0 = Sunday. */
  weekday: number;
  label: string;
  /** Null when nothing was recorded on that weekday in the window. */
  mean: number | null;
  n: number;
  /** True once this weekday alone has enough observations to be drawn. */
  ready: boolean;
  /**
   * How firmly this weekday's mean is located. Null below two observations.
   *
   * No effective-sample correction: these values are a week apart, so the
   * day-to-day carry-over that thins a daily series does not apply to them.
   * Week-to-week carry-over is real but far weaker, and correcting for it from
   * four or five observations would be guessing at a second number.
   */
  interval: ConfidenceInterval | null;
}

export interface WeekdayProfile {
  measure: WeekdayMeasure;
  /** Monday-first, the way a week is read. */
  bars: WeekdayBar[];
  /** Observations behind the whole profile. */
  n: number;
  /** Every weekday has cleared `weekdayProfile`. */
  drawable: boolean;
  /** Every weekday has cleared `weekdayClaim`: enough observations to name. */
  nameable: boolean;
  /**
   * Whether each extreme is actually separated from the weekday next to it.
   *
   * Naming the lowest of seven weekdays is choosing the smallest of seven noisy
   * numbers, and the smallest of seven noisy numbers is small partly because it
   * is noisy — the multiple-comparisons shape `docs/ANALYTICS-PLAN.md` §2 bars
   * between variables, arriving inside one. `highest` and `lowest` are set only
   * when the matching flag holds as well as the gate, so six weeks of data does
   * not entitle the app to a winner it cannot distinguish.
   *
   * The two ends are judged apart because they are two different claims: a
   * clearly lowest Monday is still clearly lowest on a week whose other six days
   * are tied at the top.
   */
  lowestDistinct: boolean;
  highestDistinct: boolean;
  /** Only set when `nameable`. */
  highest: WeekdayBar | null;
  lowest: WeekdayBar | null;
  /** The thinnest weekday's count — what the wait is actually blocked on. */
  weakest: number;
  /**
   * Which weekdays those are, Monday-first, and how far each still has to go.
   *
   * `weakest` alone says how long the wait is; this says where it is. A
   * description of the dataset's own coverage, which is the audit side of
   * `docs/ANALYTICS-PLAN.md` §1 — not an instruction to go and fill it in,
   * which §3 rule 3 bans.
   */
  thinnest: { labels: string[]; n: number; shortfall: number };
}

const LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Monday-first display order. */
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export interface WeekdayInput {
  state: DailyStateCheckIn[];
  moods: MoodCheckIn[];
}

/**
 * Build the profile over the last `days` days.
 *
 * A day contributes **one** observation — the mean of everything recorded that
 * day — rather than one per check-in. Otherwise a Saturday with four check-ins
 * would outvote a Saturday with one, and the bars would describe how often you
 * open the app on a weekend rather than how a weekend feels.
 */
export function buildWeekdayProfile(
  input: WeekdayInput,
  measure: WeekdayMeasure,
  days: number,
  today: ISODateString = todayISO(),
): WeekdayProfile {
  const from = addDays(today, -(days - 1));
  const perDay = new Map<ISODateString, number[]>();

  const add = (date: ISODateString, value: number | null | undefined) => {
    if (value == null) return;
    if (date < from || date > today) return;
    const cur = perDay.get(date);
    if (cur) cur.push(value);
    else perDay.set(date, [value]);
  };

  for (const entry of input.state) add(entry.eventDate, entry[measure]);
  for (const m of input.moods) {
    // Pre-0041 check-ins hold a hardcoded 5 for energy and stress — never asked,
    // so never counted. Their mood is on a 1–5 scale and is left out too rather
    // than rescaled into a value it never had.
    if ((m.moodScale ?? 5) !== 10) continue;
    add(m.date, m[measure]);
  }

  const byWeekday = new Map<number, number[]>();
  for (const [date, values] of perDay) {
    const weekday = new Date(`${date}T00:00:00`).getDay();
    const dayMean = values.reduce((sum, v) => sum + v, 0) / values.length;
    const cur = byWeekday.get(weekday);
    if (cur) cur.push(dayMean);
    else byWeekday.set(weekday, [dayMean]);
  }

  const bars: WeekdayBar[] = ORDER.map((weekday) => {
    const values = byWeekday.get(weekday) ?? [];
    const mean = values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
    return {
      weekday,
      label: LABELS[weekday]!,
      mean,
      n: values.length,
      ready: values.length >= EVIDENCE_GATES.weekdayProfile,
      interval: intervalFor(values, mean),
    };
  });

  const weakest = bars.reduce((min, b) => Math.min(min, b.n), Infinity);
  const drawable = bars.every((b) => b.ready);
  const nameable = bars.every((b) => b.n >= EVIDENCE_GATES.weekdayClaim);

  const ranked = [...bars].filter((b) => b.mean != null).sort((a, b) => a.mean! - b.mean!);
  const lowest = ranked[0] ?? null;
  const highest = ranked[ranked.length - 1] ?? null;
  const secondLowest = ranked[1] ?? null;
  const secondHighest = ranked[ranked.length - 2] ?? null;
  // Each extreme is tested against the one next to it, not against the opposite
  // end: the gap between Monday and Sunday says nothing about whether Monday is
  // distinguishable from Tuesday, which is what naming Monday claims.
  const clear = (a: WeekdayBar | null, b: WeekdayBar | null) =>
    !!a?.interval && !!b?.interval && separated(a.interval, b.interval);
  const lowestDistinct = clear(lowest, secondLowest);
  const highestDistinct = clear(highest, secondHighest);

  return {
    measure,
    bars,
    n: [...perDay.keys()].length,
    drawable,
    nameable,
    lowestDistinct,
    highestDistinct,
    highest: nameable && highestDistinct ? highest : null,
    lowest: nameable && lowestDistinct ? lowest : null,
    weakest: weakest === Infinity ? 0 : weakest,
    thinnest: {
      // Every weekday tied at the minimum, not just the first one found: "Tue"
      // when Tuesday and Sunday are both on two is a true sentence that leaves
      // out half the reason the claim is still waiting.
      labels: bars.filter((b) => b.n === weakest).map((b) => b.label),
      n: weakest === Infinity ? 0 : weakest,
      shortfall: Math.max(0, EVIDENCE_GATES.weekdayClaim - (weakest === Infinity ? 0 : weakest)),
    },
  };
}

/** A weekday's mean and the range the data supports for it. */
function intervalFor(values: number[], mean: number | null): ConfidenceInterval | null {
  if (mean === null || values.length < 2) return null;
  const sd = Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1));
  const half = (tQuantile95(values.length - 1) * sd) / Math.sqrt(values.length);
  return { low: mean - half, high: mean + half };
}

/**
 * Why no weekday is named, when the observations are there and the answer is
 * still no.
 *
 * Distinct from the coverage wait: "six weeks behind every weekday" and "the
 * weekdays are not far enough apart to tell them apart" are different facts,
 * and more days fixes only the first.
 */
export function weekdayOverlapNote(profile: WeekdayProfile): string | null {
  if (!profile.nameable) return null;
  const unnamed = [
    ...(profile.lowestDistinct ? [] : ['lowest']),
    ...(profile.highestDistinct ? [] : ['highest']),
  ];
  if (unnamed.length === 0) return null;
  return `Every weekday has enough behind it, and the ${unnamed.join(' and ')} ${
    unnamed.length === 1 ? 'weekday is' : 'weekdays are'
  } too close to the next to tell apart — so ${unnamed.length === 1 ? 'it is' : 'they are'} not named.`;
}

/**
 * "Tue and Sun, 2 each" — the thinnest weekdays named, not just counted.
 *
 * An observation about coverage. It deliberately stops short of saying what to
 * do with it: naming the days is the audit (`docs/ANALYTICS-PLAN.md` §1), and
 * "record a check-in on Tuesday" would be the nudge §3 rule 3 bans.
 */
export function thinnestWeekdayLabel(profile: WeekdayProfile): string {
  const { labels, n } = profile.thinnest;
  if (labels.length === 0) return `${n}`;
  if (labels.length === 7) return `${n} on every weekday`;
  const named =
    labels.length === 1
      ? labels[0]!
      : `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
  return `${named}, ${n} ${labels.length === 1 ? '' : 'each'}`.trim();
}
