import type { Routine } from '@/types';

import {
  routineDayState,
  routineTallyCaption,
  tallyRoutineDays,
  withDailyReset,
} from './routineDay';

// Wednesday 14 October 2026.
const DAY = '2026-10-14';
const WEDNESDAY = 3;

function mk(patch: Partial<Routine> = {}): Routine {
  return {
    id: 'r1',
    userId: 'local',
    name: 'Morning flow',
    type: 'morning',
    days: [],
    steps: [
      { id: 's1', title: 'Wake' },
      { id: 's2', title: 'Stretch' },
      { id: 's3', title: 'Shower' },
    ],
    completedStepIds: [],
    lastCompletedOn: DAY,
    active: true,
    createdAt: '2026-01-01T06:00:00.000Z',
    updatedAt: '2026-01-01T06:00:00.000Z',
    ...patch,
  } as Routine;
}

const at = (time: string) => new Date(`${DAY}T${time}:00`).toISOString();

describe('routineDayState', () => {
  it('reads a routine untouched today as not started, and one begun as in progress', () => {
    expect(routineDayState(mk(), [], DAY).status).toBe('notStarted');
    expect(routineDayState(mk({ completedStepIds: ['s1'] }), [], DAY).status).toBe('inProgress');
    // A start logged by hand, with no step yet, is a run that began.
    const started = mk({ startLog: [{ date: DAY, at: at('07:05') }] });
    expect(routineDayState(started, [], DAY).status).toBe('inProgress');
  });

  it('counts a skipped step as handled, so completed and skipped steps finish it', () => {
    const day = routineDayState(
      mk({ completedStepIds: ['s1', 's2'], skippedStepIds: ['s3'] }),
      [],
      DAY,
    );
    expect(day).toMatchObject({ status: 'done', completed: 2, skipped: 1, handled: 3, total: 3 });
  });

  it('reads a swap as replaced whatever its steps say — a swap is never a finish', () => {
    const plan = mk({ id: 'plan-b', name: 'Ten-minute reset' });
    const swapped = mk({
      completedStepIds: ['s1', 's2', 's3'],
      swapLog: [{ date: DAY, withRoutineId: 'plan-b', at: at('07:10') }],
    });
    const day = routineDayState(swapped, [swapped, plan], DAY);
    expect(day.status).toBe('replaced');
    expect(day.replacedBy?.name).toBe('Ten-minute reset');
    expect(day.settled).toBe(true);
  });

  it('reads a skip before the steps: skipped after two steps is skipped, with the two kept', () => {
    const day = routineDayState(
      mk({ completedStepIds: ['s1', 's2'], skippedOn: DAY, skippedDates: [DAY] }),
      [],
      DAY,
    );
    expect(day.status).toBe('skipped');
    expect(day.completed).toBe(2);
  });

  it('reads a stopped run as stopped until every step is handled', () => {
    const stopped = mk({
      completedStepIds: ['s1'],
      startLog: [{ date: DAY, at: at('07:00'), stoppedAt: at('07:20') }],
    });
    expect(routineDayState(stopped, [], DAY).status).toBe('stopped');
    expect(
      routineDayState({ ...stopped, completedStepIds: ['s1', 's2', 's3'] }, [], DAY).status,
    ).toBe('done');
  });

  it('is due on its own days, or when standing in for a routine that was', () => {
    const sundays = mk({ id: 'reset', days: [0] });
    expect(new Date(`${DAY}T00:00:00`).getDay()).toBe(WEDNESDAY);
    expect(routineDayState(sundays, [sundays], DAY).due).toBe(false);
    const morning = mk({
      id: 'morning',
      swapLog: [{ date: DAY, withRoutineId: 'reset', at: at('07:10') }],
    });
    const day = routineDayState(sundays, [sundays, morning], DAY);
    expect(day.due).toBe(true);
    expect(day.standingInFor?.id).toBe('morning');
  });

  it('reads yesterday’s ticks as gone — the reset is applied, whoever asks', () => {
    const stale = mk({ lastCompletedOn: '2026-10-13', completedStepIds: ['s1', 's2', 's3'] });
    expect(routineDayState(stale, [], DAY)).toMatchObject({ status: 'notStarted', handled: 0 });
  });

  it('counts only the steps the routine has now, so an edit can’t read "4/3"', () => {
    const day = routineDayState(
      mk({ completedStepIds: ['s1'], skippedStepIds: ['gone', 's2'] }),
      [],
      DAY,
    );
    expect(day).toMatchObject({ handled: 2, total: 3 });
  });
});

describe('withDailyReset', () => {
  it('returns the same object when there is nothing of yesterday to clear', () => {
    const untouched = mk({ lastCompletedOn: '2026-10-13' });
    expect(withDailyReset(untouched, DAY)).toBe(untouched);
    const fresh = mk({ completedStepIds: ['s1'] });
    expect(withDailyReset(fresh, DAY)).toBe(fresh);
  });
});

describe('the day’s routines as a count', () => {
  const state = (patch: Partial<Routine>, all: Routine[] = []) =>
    routineDayState(mk(patch), all, DAY);

  it('takes a skip, a swap and a stop out of both halves, and names them', () => {
    const tally = tallyRoutineDays([
      state({ completedStepIds: ['s1', 's2', 's3'] }),
      state({}),
      state({ skippedOn: DAY, skippedDates: [DAY] }),
      state({ swapLog: [{ date: DAY, withRoutineId: 'x', at: at('07:00') }] }),
      state({
        completedStepIds: ['s1'],
        startLog: [{ date: DAY, at: at('07:00'), stoppedAt: at('07:10') }],
      }),
    ]);
    expect(tally).toEqual({ done: 1, counted: 2, skipped: 1, replaced: 1, stopped: 1 });
    expect(routineTallyCaption(tally)).toBe(
      '1 of 2 done · 1 skipped · 1 swapped · 1 stopped early',
    );
  });

  it('says only what was set aside when nothing is left to count', () => {
    const tally = tallyRoutineDays([
      state({ swapLog: [{ date: DAY, withRoutineId: 'x', at: at('07:00') }] }),
    ]);
    expect(routineTallyCaption(tally)).toBe('1 swapped');
  });
});
