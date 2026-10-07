import type { DailyStateCheckIn } from '@/types';

import { addDays } from '../date';
import {
  buildResponsePace,
  LEFT_OPEN_MS,
  responsePaceFinding,
  straightLiningFinding,
} from './responseQuality';

/**
 * Both indices are relative or conditional by design, and the tests pin the
 * conditions rather than the arithmetic: what is excluded, what is compared to
 * what, and when the app declines to say anything at all.
 */

const TODAY = '2026-09-30';
const day = (n: number) => addDays(TODAY, -n);

function checkIn(
  date: string,
  values: Partial<Record<'mood' | 'energy' | 'stress' | 'anxiety' | 'motivation', number>>,
  durationMs: number | null,
): DailyStateCheckIn {
  return {
    id: `${date}-${durationMs}`,
    userId: 'u',
    eventDate: date,
    slot: 'morning',
    recordedAt: `${date}T07:00:00.000Z`,
    source: 'manual',
    durationMs,
    mood: values.mood ?? null,
    energy: values.energy ?? null,
    stress: values.stress ?? null,
    anxiety: values.anxiety ?? null,
    connection: null,
    motivation: values.motivation ?? null,
    sleepQuality: null,
    restedness: null,
    loneliness: null,
    lifeSatisfaction: null,
    selfEfficacy: null,
    selfTrust: null,
    agency: null,
    meaning: null,
    createdAt: `${date}T07:00:00.000Z`,
    updatedAt: `${date}T07:00:00.000Z`,
  } as DailyStateCheckIn;
}

const FOUR = { mood: 6, energy: 5, stress: 3, anxiety: 2 };

describe('pace', () => {
  it('measures seconds per question answered, not per check-in', () => {
    // Eight seconds for four questions is two a question; the same eight for
    // two questions is four. A whole-check-in duration cannot tell them apart.
    const pace = buildResponsePace(
      [checkIn(day(1), FOUR, 8000), checkIn(day(2), { mood: 6, energy: 5 }, 8000)],
      28,
      TODAY,
    );
    expect(pace.timed.map((t) => t.secondsPerItem).sort()).toEqual([2, 4]);
  });

  it('leaves an untimed check-in out rather than counting it as fast', () => {
    const pace = buildResponsePace([checkIn(day(1), FOUR, null)], 28, TODAY);
    expect(pace.timed).toEqual([]);
    expect(pace.untimed).toBe(1);
  });

  it('sets aside a screen left open, rather than letting it drag the median', () => {
    const pace = buildResponsePace([checkIn(day(1), FOUR, LEFT_OPEN_MS + 1)], 28, TODAY);
    expect(pace.timed).toEqual([]);
    expect(pace.leftOpen).toBe(1);
  });

  it('calls a check-in rushed against the person’s own pace, not a fixed one', () => {
    // Twelve check-ins at 3 s a question and two at 1 s. A fixed one-second
    // floor would flag neither of the fast ones; against this person's own
    // median of 3 s, both went at under half.
    const usual = Array.from({ length: 12 }, (_, i) => checkIn(day(i + 1), FOUR, 12_000));
    const quick = [checkIn(day(14), FOUR, 4000), checkIn(day(15), FOUR, 4000)];
    const f = responsePaceFinding([...usual, ...quick], 28, TODAY);
    expect(f.ready).toBe(true);
    expect(f.statement).toBe('A question usually takes about 3 seconds to answer.');
    expect(f.detail).toContain('2 of 14 went at under half that pace');
  });

  it('carries the practice effect where a reader would otherwise misread it', () => {
    const usual = Array.from({ length: 12 }, (_, i) => checkIn(day(i + 1), FOUR, 12_000));
    expect(responsePaceFinding(usual, 28, TODAY).detail).toContain('quicker as the questions');
  });

  it('waits for twelve timed check-ins, and says what the untimed ones are', () => {
    const f = responsePaceFinding(
      [checkIn(day(1), FOUR, 12_000), checkIn(day(2), FOUR, null)],
      28,
      TODAY,
    );
    expect(f.ready).toBe(false);
    expect(f.gap).toContain('1 check-in has no time recorded');
  });
});

describe('straight-lining', () => {
  it('counts a check-in that gave every question the same answer', () => {
    const eligible = Array.from({ length: 11 }, (_, i) => checkIn(day(i + 1), FOUR, null));
    const flat = checkIn(day(12), { mood: 5, energy: 5, stress: 5, anxiety: 5 }, null);
    const f = straightLiningFinding([...eligible, flat], 28, TODAY);
    expect(f.ready).toBe(true);
    expect(f.statement).toBe('1 of 12 check-ins gave every question the same answer.');
  });

  it('does not judge a check-in with too few answers to tell', () => {
    // Three of three the same is often just a level day.
    const f = straightLiningFinding(
      [checkIn(day(1), { mood: 5, energy: 5, stress: 5 }, null)],
      28,
      TODAY,
    );
    expect(f.n).toBe(0);
  });

  it('does not need a duration — it reads the answers, not the clock', () => {
    const many = Array.from({ length: 12 }, (_, i) => checkIn(day(i + 1), FOUR, null));
    expect(straightLiningFinding(many, 28, TODAY).ready).toBe(true);
  });

  it('allows that a uniform day is a real day', () => {
    const many = Array.from({ length: 12 }, (_, i) => checkIn(day(i + 1), FOUR, null));
    expect(straightLiningFinding(many, 28, TODAY).detail).toContain('a real day');
  });
});
