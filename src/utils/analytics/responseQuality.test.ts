import type { DailyStateCheckIn, StateSlot } from '@/types';

import { addDays } from '../date';
import {
  buildResponsePace,
  LEFT_OPEN_MS,
  responsePaceFinding,
  sameAnswerFindings,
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

describe('the same answer, day after day', () => {
  /** One check-in per day in `slot`, answering energy with `values[i]` on day i+1. */
  function energies(values: (number | null)[], slot: StateSlot = 'morning') {
    return values.map((energy, i) => ({
      ...checkIn(day(i + 1), energy === null ? {} : { energy }, null),
      id: `${slot}-${i}`,
      slot,
    }));
  }
  const find = (groups: ReturnType<typeof sameAnswerFindings>, slot: StateSlot, measure: string) =>
    groups.find((g) => g.slot === slot)!.findings.find((f) => f.id.endsWith(`-${measure}`))!;

  it('states how often the most common answer was given, and how many answers were used', () => {
    const values = [5, 5, 5, 5, 5, 5, 5, 5, 4, 6, 7, 5, 5, 5];
    const f = find(sameAnswerFindings(energies(values), 28, TODAY), 'morning', 'energy');
    expect(f.ready).toBe(true);
    expect(f.statement).toBe('Answered 5 on 11 of 14 check-ins.');
    expect(f.figure).toBe('79%');
    expect(f.detail).toBe("4 of the scale's 10 answers used, from 4 to 7.");
  });

  it('says so plainly when one answer is the only answer', () => {
    const f = find(sameAnswerFindings(energies(Array(12).fill(6)), 28, TODAY), 'morning', 'energy');
    expect(f.statement).toBe('Answered 6 on all 12 check-ins.');
    expect(f.detail).toBe('No other answer was given.');
  });

  it('names every answer tied for most common rather than picking one', () => {
    const values = [4, 4, 4, 4, 6, 6, 6, 6, 5, 5, 3, 7];
    const f = find(sameAnswerFindings(energies(values), 28, TODAY), 'morning', 'energy');
    expect(f.statement).toBe('Answered 4 or 6 most often — each on 4 of 12 check-ins.');
  });

  it('keeps the slots apart: constant at each end is not split down the middle', () => {
    const entries = [
      ...energies(Array(12).fill(7), 'morning'),
      ...energies(Array(12).fill(4), 'evening'),
    ];
    const groups = sameAnswerFindings(entries, 28, TODAY);
    expect(find(groups, 'morning', 'energy').figure).toBe('100%');
    expect(find(groups, 'evening', 'energy').figure).toBe('100%');
  });

  it('counts only the questions answered, and waits for twelve answers', () => {
    const values = [5, 5, null, 5, null, 5, 5, 5, 5, 5, 5, 5, 5];
    const f = find(sameAnswerFindings(energies(values), 28, TODAY), 'morning', 'energy');
    expect(f.ready).toBe(false);
    expect(f.n).toBe(11);
    // An unanswered question in a slot that was answered is waiting, not missing.
    expect(find(sameAnswerFindings(energies(values), 28, TODAY), 'morning', 'mood').n).toBe(0);
  });

  it('lists every measure the slot asks, in the instrument order, and no slot never answered', () => {
    const groups = sameAnswerFindings(energies(Array(12).fill(5)), 28, TODAY);
    expect(groups.map((g) => g.slot)).toEqual(['morning']);
    expect(groups[0]!.findings.map((f) => f.title)).toEqual([
      'Mood',
      'Energy',
      'Stress',
      'Anxiety',
      'Motivation',
      'Sleep quality',
      'Restedness',
      'Connection',
    ]);
  });

  it('reads only the window', () => {
    const f = find(sameAnswerFindings(energies(Array(20).fill(5)), 14, TODAY), 'morning', 'energy');
    // Fourteen days is today and the thirteen before it; these start yesterday.
    expect(f.n).toBe(13);
  });

  it('widens the range when the same answer comes in long runs', () => {
    // Same share, 50%, once alternating and once in two blocks: the blocks are
    // one stretch of days, not twenty-four separate looks.
    const alternating = Array.from({ length: 24 }, (_, i) => (i % 2 === 0 ? 5 : 6));
    const blocks = Array.from({ length: 24 }, (_, i) => (i < 12 ? 5 : 6));
    const width = (values: number[]) => {
      const e = find(
        sameAnswerFindings(energies(values), 28, TODAY),
        'morning',
        'energy',
      ).estimate!;
      return e.high - e.low;
    };
    expect(width(blocks)).toBeGreaterThan(width(alternating));
  });
});
