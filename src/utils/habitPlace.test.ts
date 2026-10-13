import type { Habit } from '@/types';

import { compareHabitsByPlace, compareHabitsForDay, habitDayPart } from './dayOrder';

const TODAY = '2026-10-13';

function habit(id: string, over: Partial<Habit> = {}): Habit {
  return {
    id,
    userId: 'u',
    name: id,
    icon: 'leaf-outline',
    color: '#7E9B8A',
    category: 'wellness',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    createdAt: '2026-01-01T08:00:00.000Z',
    updatedAt: '2026-01-01T08:00:00.000Z',
    ...over,
  } as Habit;
}

const order = (habits: Habit[]) => [...habits].sort(compareHabitsByPlace).map((h) => h.id);

describe('the part of the day a habit belongs to', () => {
  it('splits the clock at noon and five', () => {
    expect(habitDayPart({ reminderTime: '06:30' })).toBe('morning');
    expect(habitDayPart({ reminderTime: '11:59' })).toBe('morning');
    expect(habitDayPart({ reminderTime: '12:00' })).toBe('afternoon');
    expect(habitDayPart({ reminderTime: '16:59' })).toBe('afternoon');
    expect(habitDayPart({ reminderTime: '17:00' })).toBe('evening');
  });

  it('reads a loose day part as itself, and no time as anytime', () => {
    expect(habitDayPart({ reminderTime: 'evening' })).toBe('evening');
    expect(habitDayPart({ reminderTime: undefined })).toBe('anytime');
  });
});

describe('the order habits are kept in', () => {
  it('keeps the shape of the day first: a placed evening habit stays in the evening', () => {
    const tea = habit('tea', { reminderTime: '21:00', sortIndex: 0 });
    const run = habit('run', { reminderTime: '06:30', sortIndex: 5 });
    expect(order([tea, run])).toEqual(['run', 'tea']);
  });

  it('puts placed habits in their order, ahead of unplaced ones in the same part', () => {
    const a = habit('a', { reminderTime: '07:00' });
    const b = habit('b', { reminderTime: '08:00', sortIndex: 1 });
    const c = habit('c', { reminderTime: '09:00', sortIndex: 0 });
    expect(order([a, b, c])).toEqual(['c', 'b', 'a']);
  });

  it('leaves unplaced habits in time, then name, order — nothing moves until moved', () => {
    const b = habit('b', { reminderTime: '07:00' });
    const a = habit('a', { reminderTime: '07:00' });
    const early = habit('early', { reminderTime: '06:00' });
    expect(order([b, a, early])).toEqual(['early', 'a', 'b']);
  });

  it('still sinks a done habit below the open ones on the day', () => {
    const done = habit('done', { reminderTime: '06:00', sortIndex: 0, completedDates: [TODAY] });
    const open = habit('open', { reminderTime: '21:00' });
    expect([done, open].sort((x, y) => compareHabitsForDay(x, y, TODAY)).map((h) => h.id)).toEqual([
      'open',
      'done',
    ]);
  });
});
