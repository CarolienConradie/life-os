import { ALL_STATE_MEASURES } from '@/constants/dailyState';
import type { DailyStateCheckIn, ISODateString } from '@/types';

import { addDays, todayISO } from '../date';
import { medianInterval, percentRange, rateEstimate, wilson } from './estimate';
import { type Finding, finding } from './gate';

/**
 * Were the answers given, or just clicked through?
 *
 * Two standard careless-responding indices from the survey-methodology
 * literature, adapted for a daily instrument answered by one person for months.
 * Both live on the audit side of the page (`docs/ANALYTICS-PLAN.md` §1). Neither
 * is ever shown where the check-in is answered: telling someone mid-ritual that
 * they are answering quickly would change how they answer, which is the
 * measurement contaminating itself.
 *
 * ── Speeding, measured against yourself ─────────────────────────────────────
 *
 * The one-shot-survey version flags anyone under a fixed pace — a second or so
 * a question. That is wrong for this instrument. Daily check-ins get faster as
 * the person learns them (the practice effect is one of the most reliable
 * findings in ecological momentary assessment), and people read at different
 * speeds. A fixed threshold would flag practice as carelessness and a fast
 * reader as a careless one.
 *
 * So the pace is per question answered (an eight-question morning and a
 * four-question midday are not comparable as wholes), and a check-in counts as
 * rushed only against **this person's own typical pace in the same window**:
 * under half of it. The window's median moves with practice, which is the point.
 *
 * ── Straight-lining ─────────────────────────────────────────────────────────
 *
 * Every question given the same number. Counted only on check-ins with at least
 * four answered questions, because three identical answers out of three is
 * often just a level day. The questions measure different things in different
 * directions — mood and stress are not meant to move together — so the same
 * value on all of them is a pattern worth seeing, though not proof of anything:
 * a person can honestly feel like a six about everything.
 *
 * ── What is excluded, and said so ───────────────────────────────────────────
 *
 * Durations are captured raw (`useAnswerTimer`), and this is where the rules
 * live, so they can change and rerun over everything already collected:
 *
 * - null durations — interrupted, edited, or from before migration 0050 — are
 *   not timed check-ins, and are not counted as fast or slow;
 * - a screen open more than fifteen minutes in the foreground was left open,
 *   not answered slowly, and is excluded from the median and counted apart.
 */

/** Beyond this, a check-in was left open rather than answered slowly. */
export const LEFT_OPEN_MS = 15 * 60 * 1000;

/** Under this fraction of the person's own median pace counts as rushed. */
export const RUSHED_FRACTION = 0.5;

/** The fewest answered questions a straight-lining check can be made on. */
export const STRAIGHT_LINE_MIN_ITEMS = 4;

interface Timed {
  date: ISODateString;
  secondsPerItem: number;
}

function answeredValues(entry: DailyStateCheckIn): number[] {
  return ALL_STATE_MEASURES.map((m) => entry[m]).filter((v): v is number => v != null);
}

function inWindow(entries: DailyStateCheckIn[], windowDays: number, today: ISODateString) {
  const from = addDays(today, -(windowDays - 1));
  return entries.filter((e) => e.eventDate >= from && e.eventDate <= today);
}

export interface ResponsePace {
  timed: Timed[];
  leftOpen: number;
  untimed: number;
}

export function buildResponsePace(
  entries: DailyStateCheckIn[],
  windowDays: number,
  today: ISODateString = todayISO(),
): ResponsePace {
  const timed: Timed[] = [];
  let leftOpen = 0;
  let untimed = 0;
  for (const entry of inWindow(entries, windowDays, today)) {
    const items = answeredValues(entry).length;
    const ms = entry.durationMs;
    if (ms == null || items === 0) {
      untimed += 1;
      continue;
    }
    if (ms > LEFT_OPEN_MS) {
      leftOpen += 1;
      continue;
    }
    timed.push({ date: entry.eventDate, secondsPerItem: ms / 1000 / items });
  }
  return { timed, leftOpen, untimed };
}

/**
 * How long a question usually takes, and how many check-ins went far faster
 * than that.
 */
export function responsePaceFinding(
  entries: DailyStateCheckIn[],
  windowDays: number,
  today: ISODateString = todayISO(),
): Finding {
  const pace = buildResponsePace(entries, windowDays, today);
  const seconds = pace.timed.map((t) => t.secondsPerItem);
  const sorted = [...seconds].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length === 0
      ? 0
      : sorted.length % 2 === 0
        ? (sorted[mid - 1]! + sorted[mid]!) / 2
        : sorted[mid]!;
  const rushed = seconds.filter((s) => s < median * RUSHED_FRACTION).length;

  return finding({
    id: 'response-pace',
    title: 'How long a question takes to answer',
    n: pace.timed.length,
    gate: 'responseQuality',
    unit: 'timed check-ins',
    gap: () =>
      pace.untimed > 0
        ? `${pace.untimed} check-in${pace.untimed === 1 ? ' has' : 's have'} no time recorded — answered before timing began, interrupted by leaving the app, or edited afterwards — and none of those count.`
        : 'Only check-ins answered in one sitting are timed.',
    statement: () => `A question usually takes about ${secondsWord(median)} to answer.`,
    figure: () => `${Math.round(median * 10) / 10} s`,
    estimate: () => {
      const band = medianInterval(seconds) ?? { low: median, high: median };
      return {
        value: median,
        low: band.low,
        high: band.high,
        min: 0,
        max: Math.max(6, band.high * 1.5),
        unit: 'seconds' as const,
      };
    },
    precision: () => {
      const band = medianInterval(seconds);
      return band
        ? `Consistent with a typical pace anywhere from ${secondsWord(band.low)} to ${secondsWord(band.high)} a question.`
        : `From ${pace.timed.length} timed check-ins.`;
    },
    detail: () => {
      const parts = [`${rushed} of ${pace.timed.length} went at under half that pace.`];
      if (pace.leftOpen > 0) {
        parts.push(
          `${pace.leftOpen} left open for over fifteen minutes ${pace.leftOpen === 1 ? 'is' : 'are'} not counted.`,
        );
      }
      // The practice effect, stated where a reader would otherwise misread it.
      parts.push('Check-ins usually get quicker as the questions become familiar.');
      return parts.join(' ');
    },
  });
}

/** Same answer on every question, among check-ins with enough questions to tell. */
export function straightLiningFinding(
  entries: DailyStateCheckIn[],
  windowDays: number,
  today: ISODateString = todayISO(),
): Finding {
  const eligible = inWindow(entries, windowDays, today)
    .map(answeredValues)
    .filter((values) => values.length >= STRAIGHT_LINE_MIN_ITEMS);
  const flat = eligible.filter((values) => values.every((v) => v === values[0])).length;

  return finding({
    id: 'straight-lining',
    title: 'Check-ins with the same answer to every question',
    n: eligible.length,
    gate: 'responseQuality',
    unit: `check-ins with ${STRAIGHT_LINE_MIN_ITEMS} or more answers`,
    statement: () =>
      flat === 0
        ? `None of ${eligible.length} check-ins gave every question the same answer.`
        : `${flat} of ${eligible.length} check-ins gave every question the same answer.`,
    precision: () =>
      `Consistent with that happening on anywhere from ${percentRange(wilson(flat, eligible.length))} of check-ins.`,
    figure: () => `${flat} of ${eligible.length}`,
    estimate: () => rateEstimate(flat, eligible.length),
    detail: () =>
      'The questions measure different things in different directions, so a uniform answer is worth noticing — though a day that is a six about everything is a real day.',
  });
}

function secondsWord(s: number): string {
  const rounded = s < 10 ? Math.round(s * 10) / 10 : Math.round(s);
  return `${rounded} second${rounded === 1 ? '' : 's'}`;
}
