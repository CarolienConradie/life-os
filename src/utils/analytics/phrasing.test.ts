import { finding } from './gate';
import { phrasingSources, verifyPhrasing } from './phrasing';

const sources = [
  {
    statement: 'Run on 12 of 30 scheduled days (40%).',
    detail: '12 finished, 0 begun and left, 2 skipped, 4 replaced, 12 untouched.',
  },
  {
    statement: 'Usually begins 30 minutes after the time it is planned for (07:00).',
    detail: 'Within 15 minutes on 2 of 12 recorded starts. Earliest 06:52, latest 07:40.',
  },
];

describe('what is sent out', () => {
  it('sends only the sentences that already cleared their gate', () => {
    const ready = finding({
      id: 'a',
      title: 'Ready',
      n: 30,
      gate: 10,
      statement: () => 'Run on 12 of 30 scheduled days.',
    });
    const waiting = finding({
      id: 'b',
      title: 'Waiting',
      n: 2,
      gate: 10,
      statement: () => 'Never built, never sent.',
    });
    expect(phrasingSources([ready, waiting])).toEqual([
      { statement: 'Run on 12 of 30 scheduled days.', detail: undefined },
    ]);
  });
});

describe('the verifier', () => {
  const pass = (text: string) => verifyPhrasing(sources, text);

  it('accepts a faithful summary', () => {
    const v = pass(
      'The morning routine ran on 12 of 30 scheduled days. When it did run it usually began 30 minutes after the 07:00 it is planned for.',
    );
    expect(v.ok).toBe(true);
    expect(v.text).toContain('12 of 30');
  });

  it('accepts a summary that drops figures — omitting is not inventing', () => {
    expect(pass('The morning routine ran on fewer than half of its scheduled days.').ok).toBe(true);
  });

  it('rejects an invented figure', () => {
    const v = pass('The morning routine ran on 12 of 30 days, up 8 points on last month.');
    expect(v.ok).toBe(false);
    expect(v.rejection).toEqual({ reason: 'invented-number', found: '8' });
  });

  it('rejects a rounded figure, which reads exactly like a real one', () => {
    // 45 is not in the source; 40 is.
    expect(pass('It ran on roughly 45% of scheduled days.').ok).toBe(false);
  });

  it('accepts a clock time rewritten without its punctuation', () => {
    // 07:00 yields 7 and 0, so "7am" is the same figure in different clothes.
    expect(pass('It usually begins 30 minutes after the 7am it is planned for.').ok).toBe(true);
  });

  it.each([
    ['you should start the morning routine earlier', 'recommendation'],
    ['try to keep the start time steadier', 'recommendation'],
    ['a target of 20 days would be within reach', 'recommendation'],
    ['this is a good run rate', 'verdict'],
    ['the evening routine is better than the morning one', 'verdict'],
    ['the morning routine is slipping', 'verdict'],
  ])('rejects %s — the app observes, it does not grade or advise', (text) => {
    expect(pass(`The routine ran on 12 of 30 days and ${text}.`).ok).toBe(false);
  });

  it.each([
    'it ran on 12 of 30 days because the start time drifted',
    'the late starts are linked to the days it did not finish',
    'the 30 minute drift explains the 12 untouched days',
  ])('rejects a relationship the app refuses to compute: %s', (text) => {
    const v = pass(text);
    expect(v.ok).toBe(false);
    expect(v.rejection).toMatchObject({ reason: 'banned-phrase', rule: 'causal' });
  });

  it('does not trip on the reporting vocabulary it exists to allow', () => {
    // "starts", "started", "targeting" — none of these are the banned phrases,
    // and a check that blocked them would block the findings themselves.
    expect(pass('It started on 12 of 30 days; recorded starts began 30 minutes late.').ok).toBe(
      true,
    );
  });

  it('rejects an essay', () => {
    expect(pass('It ran on 12 of 30 days. '.repeat(30)).ok).toBe(false);
  });

  it('rejects an empty answer rather than showing a blank card', () => {
    expect(pass('   ').rejection).toEqual({ reason: 'empty' });
  });

  it('never returns a repaired version of a rejected paragraph', () => {
    // A model that broke one rule is not a trustworthy source for the rest of
    // the sentence either, so the whole paragraph goes.
    expect(pass('It ran on 12 of 30 days and you should try to do better.').text).toBeNull();
  });
});
