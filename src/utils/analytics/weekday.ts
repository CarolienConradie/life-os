import type { DailyStateCheckIn, ISODateString, MoodCheckIn } from '@/types';

import { addDays, todayISO } from '../date';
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
}

export interface WeekdayProfile {
  measure: WeekdayMeasure;
  /** Monday-first, the way a week is read. */
  bars: WeekdayBar[];
  /** Observations behind the whole profile. */
  n: number;
  /** Every weekday has cleared `weekdayProfile`. */
  drawable: boolean;
  /** Every weekday has cleared `weekdayClaim`, so a winner may be named. */
  nameable: boolean;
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
    return {
      weekday,
      label: LABELS[weekday]!,
      mean: values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null,
      n: values.length,
      ready: values.length >= EVIDENCE_GATES.weekdayProfile,
    };
  });

  const weakest = bars.reduce((min, b) => Math.min(min, b.n), Infinity);
  const drawable = bars.every((b) => b.ready);
  const nameable = bars.every((b) => b.n >= EVIDENCE_GATES.weekdayClaim);

  const ranked = [...bars].filter((b) => b.mean != null).sort((a, b) => a.mean! - b.mean!);

  return {
    measure,
    bars,
    n: [...perDay.keys()].length,
    drawable,
    nameable,
    highest: nameable ? (ranked[ranked.length - 1] ?? null) : null,
    lowest: nameable ? (ranked[0] ?? null) : null,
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
