import type { InstrumentChange } from '@/constants/instrumentChanges';

import { formatDate } from '../date';
import {
  changesWithin,
  describeChanges,
  pooledChangeNote,
  questionChangeNote,
  windowChangesNote,
} from './instrument';

/**
 * The ledger is only useful where a window crosses it, so the tests pin the
 * crossing rule and the words — against the real ledger where the words matter,
 * and a made-up one where the rule does.
 */

const reworded: InstrumentChange = {
  date: '2026-09-01',
  kind: 'wording',
  source: 'state',
  slot: 'morning',
  measure: 'energy',
  before: 'How much energy do I currently have?',
  after: 'How much energy do I have right now?',
  ref: 'test',
};

describe('which changes a window crosses', () => {
  it('counts a change strictly inside the window, and one on its last day', () => {
    expect(changesWithin('2026-08-20', '2026-09-10', [reworded])).toHaveLength(1);
    expect(changesWithin('2026-08-20', '2026-09-01', [reworded])).toHaveLength(1);
  });

  it('does not count a change on the first day: everything inside is the new version', () => {
    expect(changesWithin('2026-09-01', '2026-09-28', [reworded])).toEqual([]);
  });

  it('does not count a change before or after the window', () => {
    expect(changesWithin('2026-09-02', '2026-09-28', [reworded])).toEqual([]);
    expect(changesWithin('2026-08-01', '2026-08-31', [reworded])).toEqual([]);
  });
});

describe('the record in words', () => {
  it('describes the real ledger by date, scale and additions before wording', () => {
    expect(windowChangesNote('2026-07-15', '2026-10-13')).toBe(
      `The questions changed inside this window. ${formatDate('2026-08-27')}: quick mood moved from 1–5 to 1–10; the quick check-in began asking energy and stress. ${formatDate('2026-09-01')}: the midday check-in began; morning energy, stress and anxiety reworded; evening stress and anxiety reworded. Figures that cross a change say so.`,
    );
  });

  it('says nothing when the window crosses nothing', () => {
    expect(windowChangesNote('2026-09-16', '2026-10-13')).toBeNull();
  });

  it('names the old wording on the row of the question that changed', () => {
    expect(questionChangeNote('morning', 'energy', '2026-08-20', '2026-09-16')).toBe(
      `Reworded on ${formatDate('2026-09-01')}; before, it asked “How much energy do I currently have?”. Readings either side answer slightly different questions.`,
    );
    // Evening energy was already worded this way.
    expect(questionChangeNote('evening', 'energy', '2026-08-20', '2026-09-16')).toBeNull();
  });

  it('says a new slot only covers part of the window', () => {
    expect(questionChangeNote('midday', 'mood', '2026-08-20', '2026-09-16')).toBe(
      `First asked on ${formatDate('2026-09-01')}, so only part of this window has it.`,
    );
  });

  it('collects every change feeding a pooled measure, a new slot included', () => {
    const note = pooledChangeNote('energy', '2026-08-19', '2026-10-13')!;
    expect(note).toContain('The questions behind energy changed inside the days compared.');
    expect(note).toContain('the quick check-in began asking energy');
    expect(note).toContain('the midday check-in began asking energy');
    expect(note).toContain('morning energy reworded');
    expect(note).toContain('Part of this difference may be the questions rather than you.');
    expect(pooledChangeNote('energy', '2026-09-16', '2026-10-13')).toBeNull();
  });

  it('lists three measures with a comma and an and', () => {
    const three = (['energy', 'stress', 'anxiety'] as const).map((measure) => ({
      ...reworded,
      measure,
    }));
    expect(describeChanges(three)).toBe(
      `${formatDate('2026-09-01')}: morning energy, stress and anxiety reworded.`,
    );
  });
});
