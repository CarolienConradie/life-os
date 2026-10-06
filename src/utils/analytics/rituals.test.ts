import { addDays } from '../date';
import { buildRitualFindings, buildRitualSkips } from './rituals';

/**
 * A stood-down ritual is a recorded decision, and the only thing in the dataset
 * that separates "not today" from "never opened the app".
 *
 * So the two things worth pinning are that it is never stated as a rate, and
 * that a ritual nobody stood down produces nothing at all rather than a zero.
 */

const TODAY = '2026-08-31';
const day = (offset: number) => addDays(TODAY, -offset);

function only(skips: Record<string, string[]>, days = 30) {
  return buildRitualFindings(skips, days, TODAY)[0]!;
}

describe('buildRitualSkips', () => {
  it('keeps the three rituals apart', () => {
    const runs = buildRitualSkips(
      { [day(1)]: ['morning', 'evening'], [day(2)]: ['evening'] },
      30,
      TODAY,
    );
    expect(runs.map((r) => [r.ritual, r.dates.length])).toEqual([
      ['morning', 1],
      ['evening', 2],
    ]);
  });

  it('leaves out a day outside the window', () => {
    const runs = buildRitualSkips({ [day(40)]: ['morning'] }, 30, TODAY);
    expect(runs).toEqual([]);
  });

  it('ignores a value that is not one of the three rituals', () => {
    // The store's map is `date → string[]`; a retired ritual name may still sit
    // in a cached entry, and it is not one of these findings.
    expect(buildRitualSkips({ [day(1)]: ['gratitude'] }, 30, TODAY)).toEqual([]);
  });
});

describe('a count, never a rate', () => {
  it('states the count and the shape of the days', () => {
    const f = only({
      [day(3)]: ['evening'],
      [day(4)]: ['evening'],
      [day(5)]: ['evening'],
      [day(9)]: ['evening'],
    });
    expect(f.title).toBe('Evening reflection — days stood down');
    expect(f.statement).toBe(
      'Stood down 4 times in this window — one run of 3 days and 1 single day.',
    );
  });

  it('says a single day was a single day', () => {
    expect(only({ [day(2)]: ['morning'] }).statement).toBe(
      'Stood down once in this window, on its own.',
    );
  });

  it('says when the days were all separate', () => {
    expect(only({ [day(2)]: ['midday'], [day(8)]: ['midday'] }).statement).toBe(
      'Stood down twice in this window, each on a separate day.',
    );
  });

  it('never puts a denominator on it', () => {
    // A rate would pool "I was here and chose not to" with "I was not here",
    // which is the distinction this log exists to keep.
    const f = only({ [day(2)]: ['morning'], [day(3)]: ['morning'] });
    // "one run of 2 days" is a shape, not a denominator; "2 of 30" would be one.
    expect(f.statement).not.toMatch(/\d+ of \d+/);
    expect(f.statement).not.toMatch(/%/);
  });

  it('states one recorded skip without waiting for a tenth', () => {
    const f = only({ [day(1)]: ['morning'] });
    expect(f.ready).toBe(true);
    expect(f.n).toBe(1);
  });

  it('names the last day it happened', () => {
    expect(only({ [day(2)]: ['morning'], [day(9)]: ['morning'] }).detail).toBe(
      `Last on ${day(2)}.`,
    );
  });
});

describe('what is not shown', () => {
  it('produces no card for a ritual that was never stood down', () => {
    expect(buildRitualFindings({}, 30, TODAY)).toEqual([]);
  });

  it('produces one card per ritual that was', () => {
    const findings = buildRitualFindings({ [day(1)]: ['morning', 'midday', 'evening'] }, 30, TODAY);
    expect(findings.map((f) => f.id)).toEqual([
      'ritual-skips-morning',
      'ritual-skips-midday',
      'ritual-skips-evening',
    ]);
  });
});
