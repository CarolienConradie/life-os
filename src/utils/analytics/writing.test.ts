import type { MorningEntry, Reflection } from '@/types';
import { addDays } from '@/utils';

import { buildWritingSummaries } from './writing';

const TODAY = '2026-08-31';
const day = (offset: number) => addDays(TODAY, -offset);

function morning(offset: number, gratitude: string[], intention = ''): MorningEntry {
  return {
    id: `m${offset}`,
    userId: 'u',
    date: day(offset),
    gratitudeList: gratitude,
    affirmationsUsed: [],
    customAffirmations: [],
    dailyIntention: intention,
    createdAt: `${day(offset)}T07:00:00.000Z`,
  } as MorningEntry;
}

function reflection(offset: number, over: Partial<Reflection> = {}): Reflection {
  return {
    id: `r${offset}`,
    userId: 'u',
    date: day(offset),
    wentWell: '',
    challenged: '',
    learned: '',
    createdAt: `${day(offset)}T21:00:00.000Z`,
    ...over,
  } as Reflection;
}

function summary(input: { mornings?: MorningEntry[]; reflections?: Reflection[] }, source: string) {
  return buildWritingSummaries(
    { mornings: input.mornings ?? [], reflections: input.reflections ?? [] },
    30,
    TODAY,
  ).find((s) => s.source === source)!;
}

describe('buildWritingSummaries', () => {
  it('summarises nothing below five entries', () => {
    const mornings = [0, 1, 2, 3].map((i) => morning(i, ['coffee', 'coffee and rain']));
    const gratitude = summary({ mornings }, 'gratitude');

    expect(gratitude.entries).toBe(4);
    expect(gratitude.ready).toBe(false);
    expect(gratitude.themes).toEqual([]);
    expect(gratitude.shortfall).toBe(1);
  });

  it('names a term only once it spans three separate days', () => {
    const mornings = [
      ...[0, 1].map((i) => morning(i, ['the dog', 'coffee'])),
      ...[2, 3, 4].map((i) => morning(i, ['coffee'])),
    ];
    const gratitude = summary({ mornings }, 'gratitude');

    expect(gratitude.ready).toBe(true);
    expect(gratitude.themes.map((t) => t.term)).toContain('coffee');
    // "dog" appears on two days — a pair, not a pattern.
    expect(gratitude.themes.map((t) => t.term)).not.toContain('dog');
  });

  it('counts a term once per day however often it was written', () => {
    const mornings = [
      morning(0, ['coffee', 'more coffee', 'coffee again']),
      ...[1, 2, 3, 4].map((i) => morning(i, ['rain'])),
    ];
    const gratitude = summary({ mornings }, 'gratitude');

    expect(gratitude.themes.find((t) => t.term === 'coffee')).toBeUndefined();
    expect(gratitude.themes.find((t) => t.term === 'rain')?.days).toBe(4);
  });

  it('drops words that carry no subject matter', () => {
    const mornings = [0, 1, 2, 3, 4].map((i) => morning(i, ['a good day with the family']));
    const terms = summary({ mornings }, 'gratitude').themes.map((t) => t.term);

    expect(terms).toContain('family');
    expect(terms).not.toContain('good');
    expect(terms).not.toContain('day');
    expect(terms).not.toContain('with');
  });

  it('merges a plural into its singular only when both were written', () => {
    const mornings = [
      ...[0, 1, 2].map((i) => morning(i, ['my friends'])),
      ...[3, 4].map((i) => morning(i, ['a friend'])),
    ];
    const themes = summary({ mornings }, 'gratitude').themes;

    expect(themes.find((t) => t.term === 'friend')?.days).toBe(5);
    expect(themes.find((t) => t.term === 'friends')).toBeUndefined();
  });

  it('leaves a plural alone when the singular never appears', () => {
    const mornings = [0, 1, 2, 3, 4].map((i) => morning(i, ['the mountains']));
    const themes = summary({ mornings }, 'gratitude').themes;

    expect(themes.find((t) => t.term === 'mountains')?.days).toBe(5);
    expect(themes.find((t) => t.term === 'mountain')).toBeUndefined();
  });

  it('quotes the line a theme came from', () => {
    const mornings = [0, 1, 2, 3, 4].map((i) => morning(i, ['a long walk by the river with Sam']));
    const river = summary({ mornings }, 'gratitude').themes.find((t) => t.term === 'river');

    expect(river?.example).toBe('a long walk by the river with Sam');
  });

  it('counts evening gratitude into the same theme as the morning list', () => {
    const mornings = [0, 1].map((i) => morning(i, ['rain']));
    const reflections = [2, 3, 4].map((i) => reflection(i, { gratitude: ['rain'] }));
    const gratitude = summary({ mornings, reflections }, 'gratitude');

    expect(gratitude.entries).toBe(5);
    expect(gratitude.themes.find((t) => t.term === 'rain')?.days).toBe(5);
  });

  it('reports what you typically write, not the total', () => {
    const reflections = [
      ...[0, 1, 2, 3].map((i) => reflection(i, { challenged: 'one two three' })),
      reflection(4, { challenged: Array(50).fill('word').join(' ') }),
    ];
    const challenged = summary({ reflections }, 'challenged');

    expect(challenged.words).toBe(62);
    // The median resists the one long night; a mean would report 12.
    expect(challenged.typicalWords).toBe(3);
  });

  it('keeps each source separate', () => {
    const reflections = [0, 1, 2, 3, 4].map((i) =>
      reflection(i, { wentWell: 'deep work', challenged: 'interruptions' }),
    );

    expect(summary({ reflections }, 'wentWell').themes.map((t) => t.term)).toEqual([
      'deep',
      'work',
    ]);
    expect(summary({ reflections }, 'challenged').themes.map((t) => t.term)).toEqual([
      'interruptions',
    ]);
  });
});
