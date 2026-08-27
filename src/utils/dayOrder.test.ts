import type { Habit } from '@/types';

import { compareHabitsForDay, compareTasksForDay } from './dayOrder';

const DATE = '2026-08-12';

function habit(over: Partial<Habit> = {}): Habit {
  return {
    id: 'h',
    userId: 'u',
    name: 'H',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  } as Habit;
}

function order(list: Habit[]): string[] {
  return [...list].sort((a, b) => compareHabitsForDay(a, b, DATE)).map((h) => h.name);
}

describe('compareHabitsForDay', () => {
  it('orders day parts in the order the day runs', () => {
    expect(
      order([
        habit({ id: 'c', name: 'evening', reminderTime: 'evening' }),
        habit({ id: 'a', name: 'morning', reminderTime: 'morning' }),
        habit({ id: 'b', name: 'afternoon', reminderTime: 'afternoon' }),
      ]),
    ).toEqual(['morning', 'afternoon', 'evening']);
  });

  it('interleaves clock times with day parts on one timeline', () => {
    // 'morning' sorts at 09:00, 'evening' at 19:00 — a 06:40 habit precedes both.
    expect(
      order([
        habit({ id: 'b', name: 'morning-part', reminderTime: 'morning' }),
        habit({ id: 'a', name: 'early', reminderTime: '06:40' }),
        habit({ id: 'c', name: 'night', reminderTime: '22:00' }),
      ]),
    ).toEqual(['early', 'morning-part', 'night']);
  });

  it('puts untimed habits after timed ones', () => {
    expect(
      order([
        habit({ id: 'b', name: 'anytime' }),
        habit({ id: 'a', name: 'timed', reminderTime: '08:00' }),
      ]),
    ).toEqual(['timed', 'anytime']);
  });

  it('sinks skipped and completed habits below open ones', () => {
    const skipped = habit({
      id: 'a',
      name: 'skipped',
      reminderTime: '06:00',
      skips: [{ date: DATE, keepStreak: true, createdAt: '2026-08-12T00:00:00.000Z' }],
    });
    const open = habit({ id: 'b', name: 'open', reminderTime: '20:00' });
    expect(order([skipped, open])).toEqual(['open', 'skipped']);
  });
});

describe('compareHabitsForDay — held rows keep their place', () => {
  // Named so the alphabetical tie-break runs *against* the assertion: 'aaa'
  // sorts first among equals, so seeing it last proves it was sunk for being
  // handled, and seeing it first proves the hold kept it among the open rows.
  const done = habit({ id: 'done', name: 'aaa', completedDates: [DATE] });
  const open = habit({ id: 'open', name: 'bbb' });

  const sorted = (list: Habit[], hold?: ReadonlySet<string>) =>
    [...list].sort((a, b) => compareHabitsForDay(a, b, DATE, hold)).map((h) => h.name);

  it('sinks a completed habit below an open one by default', () => {
    expect(sorted([done, open])).toEqual(['bbb', 'aaa']);
  });

  it('keeps a held habit among the open rows even though it is complete', () => {
    // Without this the row is yanked to the bottom on the same frame as the
    // tap, so the stepper's check animates somewhere the finger no longer is.
    expect(sorted([done, open], new Set(['done']))).toEqual(['aaa', 'bbb']);
  });

  it('sinks it once the hold is released', () => {
    expect(sorted([done, open], new Set())).toEqual(['bbb', 'aaa']);
  });

  it('holds a skipped habit too — a skip also sinks the row', () => {
    const skipped = habit({
      id: 'skipped',
      name: 'aaa',
      skips: [{ date: DATE, keepStreak: true, createdAt: '2026-08-12T00:00:00.000Z' }],
    });
    expect(sorted([skipped, open])).toEqual(['bbb', 'aaa']);
    expect(sorted([skipped, open], new Set(['skipped']))).toEqual(['aaa', 'bbb']);
  });

  it('holding an unrelated id changes nothing', () => {
    expect(sorted([done, open], new Set(['someone-else']))).toEqual(['bbb', 'aaa']);
  });
});

describe('compareTasksForDay — overdue leads', () => {
  const t = (id: string, dueDate?: string, dueTime?: string) =>
    ({ id, title: id, dueDate, dueTime }) as unknown as Parameters<typeof compareTasksForDay>[0];
  const noneDone = () => false;

  const order = (list: ReturnType<typeof t>[], today?: string) =>
    [...list].sort((a, b) => compareTasksForDay(a, b, noneDone, today)).map((x) => x.id);

  it('puts an overdue task above one due earlier in the day', () => {
    const late = t('late', '2026-08-01', '23:00');
    const today8 = t('today8', DATE, '08:00');
    expect(order([today8, late], DATE)).toEqual(['late', 'today8']);
  });

  it('orders overdue oldest first', () => {
    expect(order([t('recent', '2026-08-10'), t('ancient', '2026-08-01')], DATE)).toEqual([
      'ancient',
      'recent',
    ]);
  });

  it('falls back to time order without a `today` argument', () => {
    // The parameter is optional so existing time-only callers are unaffected.
    const late = t('late', '2026-08-01', '23:00');
    const today8 = t('today8', DATE, '08:00');
    expect(order([late, today8])).toEqual(['today8', 'late']);
  });

  it('keeps completed tasks last regardless of how overdue they are', () => {
    const late = t('late', '2026-08-01');
    const open = t('open', DATE, '09:00');
    const done = (x: { id: string }) => x.id === 'late';
    expect(
      [late, open].sort((a, b) => compareTasksForDay(a, b, done, DATE)).map((x) => x.id),
    ).toEqual(['open', 'late']);
  });
});
