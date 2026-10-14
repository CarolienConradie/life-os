import type { Habit } from '@/types';

import {
  canTime,
  formatElapsed,
  looksForgotten,
  timerDay,
  timerElapsedMs,
  timerMinutes,
} from './habitTimer';

const habit = (over: Partial<Habit> = {}) =>
  ({
    id: 'h',
    name: 'Meditate',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    measure: { kind: 'minutes', target: 20, unit: 'min' },
    createdAt: '2026-10-01T08:00:00.000Z',
    ...over,
  }) as Habit;

describe('the timer', () => {
  it('is for a habit measured in minutes, and no other', () => {
    expect(canTime(habit())).toBe(true);
    expect(canTime(habit({ measure: { kind: 'amount', target: 2000, unit: 'ml' } }))).toBe(false);
    expect(canTime(habit({ measure: undefined }))).toBe(false);
  });

  it('reads its time from the start, and none from a start still ahead', () => {
    const start = new Date(2026, 9, 14, 7, 0, 0);
    const h = habit({ timerStartedAt: start.toISOString() });
    expect(timerElapsedMs(h, new Date(2026, 9, 14, 7, 25, 30))).toBe(25.5 * 60_000);
    expect(timerElapsedMs(h, new Date(2026, 9, 14, 6, 59, 0))).toBe(0);
    expect(timerElapsedMs(habit(), new Date())).toBe(0);
  });

  it('rounds to whole minutes, and under half a minute is none', () => {
    expect(timerMinutes(29_000)).toBe(0);
    expect(timerMinutes(31_000)).toBe(1);
    expect(timerMinutes(25.5 * 60_000)).toBe(26);
  });

  it('belongs to the day it began', () => {
    const late = new Date(2026, 9, 13, 23, 50).toISOString();
    expect(timerDay(habit({ timerStartedAt: late }))).toBe('2026-10-13');
    expect(timerDay(habit())).toBeNull();
  });

  it('asks about a stop long enough to be a timer left running', () => {
    const h = habit() as Habit & { measure: { kind: 'minutes'; target: number; unit: string } };
    expect(looksForgotten(h, 180)).toBe(false);
    expect(looksForgotten(h, 181)).toBe(true);
    const long = { ...h, measure: { ...h.measure, target: 90 } };
    expect(looksForgotten(long, 260)).toBe(false);
    expect(looksForgotten(long, 271)).toBe(true);
  });

  it('shows as a clock', () => {
    expect(formatElapsed(42_000)).toBe('0:42');
    expect(formatElapsed(12 * 60_000 + 5_000)).toBe('12:05');
    expect(formatElapsed(3_729_000)).toBe('1:02:09');
  });
});
