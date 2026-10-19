import type { Routine } from '@/types';

import { buildRoutineFindings } from './routines';

const TODAY = '2026-10-19';

function routine(patch: Partial<Routine> = {}): Routine {
  return {
    id: 'r1',
    userId: 'local',
    name: 'Morning flow',
    type: 'morning',
    days: [],
    steps: [{ id: 'wake', title: 'Wake', durationMinutes: 3 }],
    completedStepIds: [],
    active: true,
    createdAt: '2026-10-01T05:00:00.000Z',
    updatedAt: '2026-10-01T05:00:00.000Z',
    ...patch,
  } as Routine;
}

const why = (r: Routine) =>
  buildRoutineFindings([r], 28, TODAY).find((f) => f.id === 'routine-skipreasons-r1');

describe('why a routine was skipped', () => {
  it('counts the reasons given, and says how many skips gave none', () => {
    const f = why(
      routine({
        skippedDates: ['2026-10-10', '2026-10-12', '2026-10-14', '2026-10-16'],
        skipLog: [
          { date: '2026-10-10', reason: 'ill' },
          { date: '2026-10-12', reason: 'travelling', note: 'Airport day' },
          { date: '2026-10-14', reason: 'ill' },
        ],
      }),
    )!;
    expect(f.ready).toBe(true);
    expect(f.figure).toBe('3 of 4');
    expect(f.statement).toBe('Of 3 skips with a reason: 2 ill, 1 travelling.');
    expect(f.detail).toMatch(/^1 more gave no reason\./);
    // The note is the person's own writing, and nothing counts it.
    expect(`${f.statement} ${f.detail}`).not.toContain('Airport');
  });

  it('waits, saying so, when skips gave no reason', () => {
    const f = why(routine({ skippedDates: ['2026-10-10', '2026-10-12'] }))!;
    expect(f.ready).toBe(false);
    expect(f.gap).toBe('2 skips in this window, none with a reason given.');
  });

  it('is not asked of a routine never skipped in the window', () => {
    expect(why(routine())).toBeUndefined();
  });

  it('counts only the reasons for days it was skipped in the window', () => {
    const f = why(
      routine({
        skippedDates: ['2026-10-10'],
        skipLog: [
          { date: '2026-10-10', reason: 'forgot' },
          // A reason left behind for a day no longer skipped, and one from
          // before the window.
          { date: '2026-10-11', reason: 'ill' },
          { date: '2026-08-01', reason: 'ill' },
        ],
      }),
    )!;
    expect(f.statement).toBe('Of 1 skip with a reason: 1 forgot.');
  });
});
