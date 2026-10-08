import type { DailyStateCheckIn, ISODateString } from '@/types';

import { addDays, todayISO } from '../date';
import { type Finding, finding } from './gate';

/**
 * Days answered from somewhere else.
 *
 * Every state check-in has carried the IANA timezone it was answered in since
 * migration 0039, and nothing read it back. A run of days in another zone is a
 * trip, and a trip is the most common explanation for a cluster of misses that
 * otherwise reads as a collapse — which is why it belongs on the record view,
 * next to the coverage it explains.
 *
 * ── What this deliberately does not do ──────────────────────────────────────
 *
 * It does not compare the away days with any others. "Habits were logged on
 * 40% of away days against 85% at home" is a relationship between two
 * variables, and `docs/ANALYTICS-PLAN.md` §2 keeps those off the phone at every
 * sample size — a trip is also exactly the kind of confounded comparison the
 * rule exists for (the trip, the jet lag, the disrupted routine and the week
 * that prompted the trip all arrive together). The export carries each day's
 * timezone, so the notebook can do it with the caveats attached.
 *
 * **It only sees trips that cross a timezone.** A week in Cape Town from
 * Johannesburg is the same zone and leaves no trace here — which is why the
 * day-context `travel` tag exists alongside it, and why the absence of this
 * card says nothing about whether the person was away.
 *
 * **Home is the zone the whole record is mostly answered in**, not this
 * window's. A three-week trip would otherwise make the trip the home zone of a
 * fortnight's window and the first days back the "away" ones.
 */

export interface AwayDays {
  home: string | null;
  /** Days in the window answered from a zone other than home, oldest first. */
  days: { date: ISODateString; zone: string }[];
}

export function buildAwayDays(
  state: DailyStateCheckIn[],
  windowDays: number,
  today: ISODateString = todayISO(),
): AwayDays {
  const zoneByDay = new Map<ISODateString, string>();
  for (const entry of state) {
    if (entry.timezone && !zoneByDay.has(entry.eventDate)) {
      zoneByDay.set(entry.eventDate, entry.timezone);
    }
  }
  const tally = new Map<string, number>();
  for (const zone of zoneByDay.values()) tally.set(zone, (tally.get(zone) ?? 0) + 1);
  const home = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const from = addDays(today, -(windowDays - 1));
  const days = [...zoneByDay.entries()]
    .filter(([date, zone]) => date >= from && date <= today && zone !== home)
    .map(([date, zone]) => ({ date, zone }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  return { home, days };
}

/** "Europe/London" → "London"; "America/Argentina/Buenos_Aires" → "Buenos Aires". */
export function placeOf(zone: string): string {
  return (zone.split('/').pop() ?? zone).replace(/_/g, ' ');
}

/**
 * A count of away days, and where. Null when there were none — the absence of
 * a trip is not a finding, and a card saying so would be a line of page about
 * nothing.
 */
export function awayDaysFinding(
  state: DailyStateCheckIn[],
  windowDays: number,
  today: ISODateString = todayISO(),
): Finding | null {
  const { home, days } = buildAwayDays(state, windowDays, today);
  if (!home || days.length === 0) return null;
  const places = [...new Set(days.map((d) => placeOf(d.zone)))];
  const listed =
    places.length === 1
      ? places[0]
      : `${places.slice(0, -1).join(', ')} and ${places[places.length - 1]}`;

  return finding({
    id: 'away-days',
    title: 'Days answered from another timezone',
    n: days.length,
    // A recorded timezone is a recorded fact. Nothing is being estimated.
    gate: 1,
    unit: 'days',
    figure: () => `${days.length} day${days.length === 1 ? '' : 's'}`,
    statement: () =>
      `Answered from outside ${placeOf(home)} on ${days.length} day${days.length === 1 ? '' : 's'} in this window — ${listed}.`,
    detail: () =>
      `From ${days[0]!.date} to ${days[days.length - 1]!.date}. Nothing here compares those days with any others: how a trip relates to the rest of the record is a question for the export, which carries each day's timezone.`,
  });
}
