import type { ISODateString } from '@/types';

import { addDays, todayISO } from './date';

export type Ritual = 'morning' | 'midday' | 'evening';

/**
 * How far back a missed ritual can be caught up.
 *
 * Deliberately short. Self-reported state degrades quickly — "how anxious did I
 * feel on Tuesday" answered on Friday is a different measurement from the one
 * answered on Tuesday, and treating them as the same series is the kind of
 * quiet error that makes a longitudinal dataset untrustworthy. Two days back
 * recovers the realistic misses (skipped by mistake, phone dead, forgot) without
 * inviting a week of reconstruction.
 *
 * The lag is recorded regardless: `daily_state_checkins` stores `event_date`
 * (the day it is about) and `recorded_at` (when it was answered) separately, so
 * any analysis can filter on how late an answer arrived.
 */
export const CATCH_UP_DAYS = 2;

/** The dates a ritual can still be completed for, newest first: today plus the
 *  catch-up window. */
export function catchUpDates(today: ISODateString = todayISO()): ISODateString[] {
  return Array.from({ length: CATCH_UP_DAYS + 1 }, (_, i) => addDays(today, -i));
}

/** Whether `date` is still open for entry. */
export function isCatchUpDate(date: ISODateString, today: ISODateString = todayISO()): boolean {
  return date <= today && date >= addDays(today, -CATCH_UP_DAYS);
}

export type RitualStatus = 'done' | 'skipped' | 'missed' | 'open';

export interface RitualDay {
  date: ISODateString;
  morning: RitualStatus;
  midday: RitualStatus;
  evening: RitualStatus;
}

/** Only the date is read, so callers can pass whole entities or bare dates. */
type Dated = { date: ISODateString };

export interface RitualHistoryInput {
  /**
   * Morning **check-ins** — the recorded state, not the written gratitude.
   *
   * This strip used to be built from morning entries and reflections, i.e. from
   * the writing. Since the check-in and the practice were separated, the
   * writing is optional and unprompted: counting it here would mark a day
   * "missed" for skipping something the app no longer asks for, and would miss
   * a day whose numbers were recorded without a word written.
   */
  morningCheckIns: Dated[];
  /** Momentary check-ins — several a day is normal, so any one marks it done. */
  checkIns?: Dated[];
  eveningCheckIns: Dated[];
  /** date → skipped rituals, from `ritualSkipStore`. */
  skips: Record<string, Ritual[]>;
  today?: ISODateString;
}

/**
 * Per-day completion of the two rituals, newest first.
 *
 * The four statuses are kept distinct on purpose — they are not degrees of the
 * same thing:
 *
 *   - `done`    — an entry exists for that day.
 *   - `skipped` — explicitly declined. A recorded decision, not an absence.
 *   - `open`    — still available (today, or inside the catch-up window).
 *   - `missed`  — the window closed with no entry and no decision.
 *
 * Collapsing `skipped` into `missed` would throw away the only signal that
 * separates "I chose not to" from "it never happened", and missingness is not
 * random: the days a reflection gets skipped are disproportionately the hard
 * ones. Analysis needs to be able to tell them apart.
 */
export function buildRitualHistory(input: RitualHistoryInput, days: number): RitualDay[] {
  const today = input.today ?? todayISO();
  const morningDates = new Set(input.morningCheckIns.map((m) => m.date));
  const middayDates = new Set((input.checkIns ?? []).map((c) => c.date));
  const eveningDates = new Set(input.eveningCheckIns.map((r) => r.date));

  const statusFor = (date: ISODateString, ritual: Ritual, done: boolean): RitualStatus => {
    if (done) return 'done';
    if ((input.skips[date] ?? []).includes(ritual)) return 'skipped';
    // The morning and evening rituals ask how a *day* was, so they can be
    // answered late. The quick check-in asks how you feel *now* — there is no
    // honest way to fill one in for Tuesday on Thursday, so it closes with the
    // day rather than staying open through the catch-up window.
    const openable = ritual === 'midday' ? date === today : isCatchUpDate(date, today);
    return openable ? 'open' : 'missed';
  };

  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, -i);
    return {
      date,
      morning: statusFor(date, 'morning', morningDates.has(date)),
      midday: statusFor(date, 'midday', middayDates.has(date)),
      evening: statusFor(date, 'evening', eveningDates.has(date)),
    };
  });
}

/**
 * Consecutive days, ending at the most recent settled day, on which `ritual`
 * was completed.
 *
 * Two deliberate choices, both about not turning this into a scoreboard:
 *
 *   - **A still-open day never breaks the run.** Today's morning being
 *     unanswered at 09:00 must not read as a zero — the day isn't over.
 *     Counting starts from the most recent day that is actually settled.
 *   - **A skip breaks it, like a miss.** The streak counts *observations
 *     recorded*, which is what coverage means for the dataset. An excused-skip
 *     concept would make the number a judgement about the person rather than a
 *     description of the data.
 */
export function ritualStreak(history: RitualDay[], ritual: Ritual): number {
  let n = 0;
  for (const day of history) {
    const status = day[ritual];
    if (status === 'open') continue; // not yet settled — neither breaks nor counts
    if (status !== 'done') break;
    n += 1;
  }
  return n;
}

/** Share of settled days in `history` on which `ritual` was completed — the
 *  coverage figure baseline analysis actually needs. */
export function ritualCoverage(history: RitualDay[], ritual: Ritual): number | null {
  const settled = history.filter((d) => d[ritual] !== 'open');
  if (settled.length === 0) return null;
  return settled.filter((d) => d[ritual] === 'done').length / settled.length;
}
