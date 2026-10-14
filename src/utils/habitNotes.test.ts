import type { Habit } from '@/types';

import { NOTE_MAX, noteOn, recentNotes, withNote } from './habitNotes';

const habit = (notes?: Record<string, string>) => ({ notes }) as Pick<Habit, 'notes'>;

describe('a note on a day', () => {
  it('is set trimmed, and replaced by the next one for the same day', () => {
    const once = withNote(habit(), '2026-10-14', '  On the train  ');
    expect(once.notes).toEqual({ '2026-10-14': 'On the train' });
    expect(withNote(once, '2026-10-14', 'At home').notes).toEqual({ '2026-10-14': 'At home' });
  });

  it('is removed by a blank one, leaving the other days', () => {
    const h = habit({ '2026-10-13': 'Knee', '2026-10-14': 'On the train' });
    expect(withNote(h, '2026-10-14', '   ').notes).toEqual({ '2026-10-13': 'Knee' });
  });

  it('keeps no more than the limit', () => {
    const long = 'a'.repeat(NOTE_MAX + 20);
    expect(noteOn(withNote(habit(), '2026-10-14', long), '2026-10-14')).toHaveLength(NOTE_MAX);
  });

  it('lists the latest first, up to today, as many as asked', () => {
    const h = habit({
      '2026-10-10': 'one',
      '2026-10-12': 'two',
      '2026-10-14': 'three',
      '2026-10-20': 'ahead',
    });
    expect(recentNotes(h, 2, '2026-10-14')).toEqual([
      { date: '2026-10-14', text: 'three' },
      { date: '2026-10-12', text: 'two' },
    ]);
  });
});
