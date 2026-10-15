import { appliesToday } from '@/features/today/agenda';
import { routineReminderPlan } from '@/services/reminderScheduler';
import type { Routine } from '@/types';

import { buildRoutineRuns } from './analytics/routines';
import { isRoutineScheduledOn, routineDayState } from './routineDay';
import { routineRunLog } from './routineRunLog';
import { routinePlan, routineScheduleLabel } from './routineStatus';

/**
 * On-demand routines (migration 0062): no day of their own. They run when
 * chosen or standing in, and are never due — so never listed, reminded or
 * missed.
 */

const TODAY = '2026-10-14';
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00`).toISOString();

function routine(id: string, patch: Partial<Routine> = {}): Routine {
  return {
    id,
    userId: 'local',
    name: id,
    type: 'morning',
    days: [],
    steps: [
      { id: `${id}-a`, title: 'Make the bed', durationMinutes: 2 },
      { id: `${id}-b`, title: 'Glass of water', durationMinutes: 1 },
    ],
    completedStepIds: [],
    active: true,
    createdAt: '2026-10-01T05:00:00.000Z',
    updatedAt: '2026-10-01T05:00:00.000Z',
    ...patch,
  } as Routine;
}

const reset = routine('reset', {
  onDemand: true,
  // Chosen on the 12th, finished.
  startLog: [{ date: '2026-10-12', at: at('2026-10-12', '09:10') }],
  completedDates: ['2026-10-12'],
});
// Morning swapped to the reset on the 13th: the reset stood in.
const morning = routine('morning', {
  swapLog: [{ date: '2026-10-13', withRoutineId: 'reset', at: at('2026-10-13', '07:00') }],
});

describe('an on-demand routine', () => {
  it('is never scheduled, whatever its days say', () => {
    expect(isRoutineScheduledOn(reset, TODAY)).toBe(false);
    expect(isRoutineScheduledOn({ ...reset, days: [3] }, TODAY)).toBe(false);
    expect(appliesToday(reset, new Date(`${TODAY}T12:00:00`))).toBe(false);
    expect(routineScheduleLabel(reset)).toBe('Only when chosen');
  });

  it('is due only on a day it stands in', () => {
    expect(routineDayState(reset, [morning, reset], TODAY).due).toBe(false);
    expect(routineDayState(reset, [morning, reset], '2026-10-13').due).toBe(true);
  });

  it('has no time of its own, so it is never reminded', () => {
    expect(routinePlan({ ...reset, startTime: '07:00' })).toEqual({ from: 'none' });
    expect(routineReminderPlan([reset], new Date(`${TODAY}T05:00:00`))).toEqual([]);
  });

  it('is never counted as missed: its analytics days are the days it stood in', () => {
    const run = buildRoutineRuns([morning, reset], 28, TODAY).find(
      (r) => r.routine.id === 'reset',
    )!;
    // Not the 28 days of the window, each a miss: only the 13th, when it was
    // put in the morning's slot (and, as it happens, never run).
    expect(run.days.map((d) => [d.date, d.standIn, d.outcome])).toEqual([
      ['2026-10-13', true, 'untouched'],
    ]);
  });

  it('lists the runs it was chosen for as well as the ones it stood in for', () => {
    const rows = routineRunLog(reset, [morning, reset], TODAY);
    expect(rows.map((r) => [r.date, r.outcome, r.standIn])).toEqual([
      ['2026-10-13', 'untouched', true],
      ['2026-10-12', 'finished', false],
    ]);
    expect(rows[0]!.standingInForName).toBe('morning');
    expect(rows[1]).toMatchObject({ startedTime: '09:10' });
    expect(rows[1]!.plannedTime).toBeUndefined();
  });
});
