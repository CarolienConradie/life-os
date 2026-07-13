import type { ISODateString } from '@/types';

import { addDays, formatDate, todayISO } from './date';
import { weekStartISO } from './streak';

/**
 * Review cadence — the rhythm that turns LifeOS from a passive tracker into a
 * reflective practice. Two loops:
 *   • weekly   — step back once a week to see your patterns and reset.
 *   • quarterly — revisit your values and goal horizons each new quarter.
 *
 * Pure + timezone-safe (all maths go through the local-date helpers), so the
 * cadence is trivial to unit-test and never drifts by a day in UTC+offset. The
 * week boundary reuses `weekStartISO` (Monday-anchored), so any two dates in the
 * same Mon–Sun week share a key and the weekly review re-arms once per week.
 */

/** Calendar-quarter key like "2026-Q2" (Q1 Jan–Mar … Q4 Oct–Dec). */
export function quarterKey(date: ISODateString): string {
  const d = new Date(`${date}T00:00:00`);
  const q = Math.floor(d.getMonth() / 3) + 1;
  return `${d.getFullYear()}-Q${q}`;
}

/** Human quarter label like "Q2 2026". */
export function formatQuarter(date: ISODateString): string {
  const d = new Date(`${date}T00:00:00`);
  const q = Math.floor(d.getMonth() / 3) + 1;
  return `Q${q} ${d.getFullYear()}`;
}

export interface ReviewCadence {
  /** Re-arms once per week; clears when that week's review is marked done. */
  weeklyDue: boolean;
  /** Re-arms once per calendar quarter; clears when marked done. */
  quarterlyDue: boolean;
  /** Trailing-7-day window the weekly review covers, e.g. "May 31 – Jun 6". */
  weekRangeLabel: string;
  /** Current quarter, e.g. "Q2 2026". */
  quarterLabel: string;
  /** Friendly "Reviewed Jun 1" for the last weekly review, else null. */
  lastWeeklyLabel: string | null;
}

/**
 * Derives what's due from the last-reviewed timestamps. A review is "due" the
 * moment its period (week / quarter) differs from the period of the last one —
 * so it surfaces at most once per cycle and never double-nags within it. Empty
 * timestamps mean "never reviewed", so the first cycle is always due.
 */
export function reviewCadence(args: {
  lastWeeklyReviewAt?: ISODateString | null;
  lastQuarterlyReviewAt?: ISODateString | null;
  today?: ISODateString;
  /** JS weekday number (0=Sun … 6=Sat) — the day the weekly nudge should surface. */
  weeklyReviewDay?: number;
}): ReviewCadence {
  const today = args.today ?? todayISO();
  const lastWeekly = args.lastWeeklyReviewAt ?? null;
  const lastQuarterly = args.lastQuarterlyReviewAt ?? null;

  // A review is due if it hasn't been done for the current week yet AND
  // today's weekday matches (or has passed) the user's preferred review day.
  const currentWeekday = new Date(`${today}T00:00:00`).getDay();
  const preferredDay = args.weeklyReviewDay ?? 0;
  const weeklyDueByWeek = !lastWeekly || weekStartISO(lastWeekly) !== weekStartISO(today);
  const weeklyDue = weeklyDueByWeek && currentWeekday >= preferredDay;
  const quarterlyDue = !lastQuarterly || quarterKey(lastQuarterly) !== quarterKey(today);

  return {
    weeklyDue,
    quarterlyDue,
    weekRangeLabel: `${formatDate(addDays(today, -6))} – ${formatDate(today)}`,
    quarterLabel: formatQuarter(today),
    lastWeeklyLabel: lastWeekly ? `Reviewed ${formatDate(lastWeekly)}` : null,
  };
}
