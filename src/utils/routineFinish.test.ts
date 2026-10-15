import type { Routine, RoutineStepEvent } from '@/types';

import { finishLine, runFinish, runMinutesLabel } from './routineFinish';

const DAY = '2026-10-14';
const at = (hhmm: string) => new Date(`${DAY}T${hhmm}:00`).toISOString();
const done = (stepId: string, hhmm: string): RoutineStepEvent => ({
  date: DAY,
  stepId,
  status: 'completed',
  at: at(hhmm),
});
const skip = (stepId: string, hhmm: string): RoutineStepEvent => ({
  ...done(stepId, hhmm),
  status: 'skipped',
});

/** 3 + 15 + 15: a 33-minute morning, started at 07:00. */
function routine(patch: Partial<Routine>): Routine {
  return {
    id: 'r1',
    userId: 'local',
    name: 'Morning flow',
    type: 'morning',
    days: [],
    steps: [
      { id: 'wake', title: 'Wake', durationMinutes: 3, essential: true },
      { id: 'stretch', title: 'Stretch', durationMinutes: 15 },
      { id: 'shower', title: 'Shower', durationMinutes: 15, essential: true },
    ],
    completedStepIds: [],
    lastCompletedOn: DAY,
    startLog: [{ date: DAY, at: at('07:00') }],
    completedDates: [DAY],
    active: true,
    createdAt: '2026-01-01T06:00:00.000Z',
    updatedAt: '2026-01-01T06:00:00.000Z',
    ...patch,
  } as Routine;
}

const everyStep = {
  completedStepIds: ['wake', 'stretch', 'shower'],
  stepLog: [done('wake', '07:03'), done('stretch', '07:16'), done('shower', '07:29')],
};

describe('runFinish', () => {
  it('measures the run against the plan', () => {
    const f = runFinish(routine(everyStep), DAY)!;
    expect(f).toEqual({ minutes: 29, vsPlan: -4, setAside: 0 });
    expect(finishLine(f)).toBe('Done in 29 min, 4 min under plan');
  });

  it('says over as plainly as under, and right on plan when it was', () => {
    const late = routine({
      ...everyStep,
      stepLog: [done('wake', '07:03'), done('stretch', '07:22'), done('shower', '07:39')],
    });
    expect(finishLine(runFinish(late, DAY)!)).toBe('Done in 39 min, 6 min over plan');
    const exact = routine({
      ...everyStep,
      stepLog: [done('wake', '07:03'), done('stretch', '07:18'), done('shower', '07:33')],
    });
    expect(finishLine(runFinish(exact, DAY)!)).toBe('Done in 33 min, right on plan');
  });

  it('measures essentials only against the steps it kept', () => {
    const lite = routine({
      completedStepIds: ['wake', 'shower'],
      skippedStepIds: ['stretch'],
      stepLog: [done('wake', '07:03'), skip('stretch', '07:04'), done('shower', '07:20')],
    });
    // 20 minutes against Wake and Shower's 18 — not 13 under the full 33.
    expect(finishLine(runFinish(lite, DAY)!)).toBe(
      'Done in 20 min, 2 min over plan · 1 step set aside',
    );
  });

  it('leaves the plan out when a step done has no length', () => {
    const r = routine({
      ...everyStep,
      steps: [
        { id: 'wake', title: 'Wake' },
        { id: 'stretch', title: 'Stretch', durationMinutes: 15 },
        { id: 'shower', title: 'Shower', durationMinutes: 15 },
      ],
    });
    expect(finishLine(runFinish(r, DAY)!)).toBe('Done in 29 min');
  });

  it('takes the routine’s own length when nothing was set aside', () => {
    const r = routine({ ...everyStep, durationMinutes: 45 });
    expect(runFinish(r, DAY)!.vsPlan).toBe(-16);
  });

  it('says nothing without an honest length', () => {
    // Not started: no clock to read.
    expect(runFinish(routine({ ...everyStep, startLog: [] }), DAY)).toBeNull();
    // Not finished.
    expect(runFinish(routine({ ...everyStep, completedDates: [] }), DAY)).toBeNull();
    // Every step ticked at once after the fact: a length of seconds is no length.
    const batch = routine({
      ...everyStep,
      startLog: [{ date: DAY, at: at('07:29') }],
      stepLog: [done('wake', '07:29'), done('stretch', '07:29'), done('shower', '07:29')],
    });
    expect(runFinish(batch, DAY)).toBeNull();
  });
});

describe('runMinutesLabel', () => {
  it('reads minutes, then hours', () => {
    expect(runMinutesLabel(34)).toBe('34 min');
    expect(runMinutesLabel(72)).toBe('1h 12m');
    expect(runMinutesLabel(120)).toBe('2h');
  });
});
