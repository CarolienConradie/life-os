import type { Routine } from '@/types';

import { isRoutineSkippedOn } from './routineStatus';

const DAY = '2026-03-10';

function routine(overrides: Partial<Routine> = {}): Routine {
  return {
    id: 'r1',
    userId: 'u1',
    name: 'Wind-down',
    type: 'evening',
    days: [],
    steps: [],
    completedStepIds: [],
    active: true,
    createdAt: DAY,
    updatedAt: DAY,
    ...overrides,
  } as Routine;
}

describe('isRoutineSkippedOn', () => {
  it('is false for a routine that was never skipped', () => {
    expect(isRoutineSkippedOn(routine(), DAY)).toBe(false);
  });

  it('reads the durable per-day log', () => {
    expect(isRoutineSkippedOn(routine({ skippedDates: [DAY] }), DAY)).toBe(true);
  });

  it('reads `skippedOn` too, for a skip taken before the log existed', () => {
    expect(isRoutineSkippedOn(routine({ skippedOn: DAY }), DAY)).toBe(true);
  });

  it('does not leak a skip onto a neighbouring day', () => {
    const r = routine({ skippedOn: DAY, skippedDates: [DAY] });
    expect(isRoutineSkippedOn(r, '2026-03-11')).toBe(false);
    expect(isRoutineSkippedOn(r, '2026-03-09')).toBe(false);
  });

  it('finds the day among several logged skips', () => {
    const r = routine({ skippedDates: ['2026-03-01', DAY, '2026-03-20'] });
    expect(isRoutineSkippedOn(r, DAY)).toBe(true);
    expect(isRoutineSkippedOn(r, '2026-03-15')).toBe(false);
  });
});
