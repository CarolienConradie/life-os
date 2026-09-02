import type { Routine } from '@/types';

import {
  clearStartFor,
  isRoutineStoodDownOn,
  isStandingInOn,
  logStart,
  logSwap,
  routineLogByDate,
  standsInFor,
  startOn,
  substituteFor,
  swapOn,
  wasReplacedOn,
} from './routineHistory';

const routine = (over: Partial<Routine>): Routine =>
  ({
    id: 'r1',
    userId: 'u1',
    name: 'Morning',
    type: 'morning',
    days: [],
    steps: [],
    completedStepIds: [],
    active: true,
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
    ...over,
  }) as Routine;

describe('start log', () => {
  it('replaces a day’s entry rather than appending, so a correction is one start', () => {
    let log = logStart(undefined, { date: '2026-09-02', at: '2026-09-02T06:00:00.000Z' });
    log = logStart(log, { date: '2026-09-02', at: '2026-09-02T07:00:00.000Z' });
    expect(log).toHaveLength(1);
    expect(startOn(log, '2026-09-02')?.at).toBe('2026-09-02T07:00:00.000Z');
  });

  it('keeps other days untouched', () => {
    let log = logStart(undefined, { date: '2026-09-01', at: '2026-09-01T06:30:00.000Z' });
    log = logStart(log, { date: '2026-09-02', at: '2026-09-02T07:10:00.000Z' });
    expect(log).toHaveLength(2);
    expect(clearStartFor(log, '2026-09-02')).toHaveLength(1);
  });

  it('drops an absent planned time rather than storing it as a null', () => {
    const log = logStart(undefined, { date: '2026-09-02', at: '2026-09-02T07:00:00.000Z' });
    expect('plannedTime' in log[0]!).toBe(false);
  });

  it('reports no start for a day it has nothing for', () => {
    expect(startOn(undefined, '2026-09-02')).toBeUndefined();
  });
});

describe('substitution', () => {
  const original = routine({ id: 'r1', name: 'Long morning' });
  const short = routine({ id: 'r2', name: 'Ten-minute reset', days: [6] });

  const replaced = { ...original, swapLog: logSwap(undefined, 'r2', '2026-09-02') };
  const all = [replaced, short];

  it('records what ran instead, on the routine that stood down', () => {
    expect(swapOn(replaced, '2026-09-02')?.withRoutineId).toBe('r2');
    expect(wasReplacedOn(replaced, '2026-09-02')).toBe(true);
    expect(substituteFor(all, replaced, '2026-09-02')?.name).toBe('Ten-minute reset');
  });

  it('resolves the inverse without a second field to disagree with', () => {
    expect(standsInFor(all, short, '2026-09-02')).toEqual([replaced]);
    expect(isStandingInOn(all, short, '2026-09-02')).toBe(true);
    // A Tuesday, which the short routine's own schedule does not cover — it is
    // on the day only because it took over a slot in it.
    expect(isStandingInOn(all, short, '2026-09-03')).toBe(false);
  });

  it('says nothing about a day with no swap', () => {
    expect(wasReplacedOn(replaced, '2026-09-03')).toBe(false);
    expect(substituteFor(all, replaced, '2026-09-03')).toBeUndefined();
  });

  it('survives the substitute being deleted since', () => {
    expect(substituteFor([replaced], replaced, '2026-09-02')).toBeUndefined();
    // Still a replacement — the record of the decision outlives the routine.
    expect(wasReplacedOn(replaced, '2026-09-02')).toBe(true);
  });

  it('stands a routine down for a replacement as well as a skip', () => {
    expect(isRoutineStoodDownOn(replaced, '2026-09-02')).toBe(true);
    const skippedOne = routine({ skippedDates: ['2026-09-02'] });
    expect(isRoutineStoodDownOn(skippedOne, '2026-09-02')).toBe(true);
    expect(isRoutineStoodDownOn(short, '2026-09-02')).toBe(false);
  });
});

describe('the day log History renders', () => {
  const morning = routine({ id: 'r1', name: 'Morning flow' });
  const reset = routine({ id: 'r2', name: 'Ten-minute reset' });

  it('keeps replaced, skipped and completed as three separate lines', () => {
    const log = routineLogByDate([
      {
        ...morning,
        completedDates: ['2026-09-01'],
        skippedDates: ['2026-08-31'],
        swapLog: logSwap(undefined, 'r2', '2026-09-02'),
      },
      reset,
    ]);
    expect(log.get('2026-09-01')).toEqual({
      completed: ['Morning flow'],
      skipped: [],
      replaced: [],
    });
    expect(log.get('2026-08-31')?.skipped).toEqual(['Morning flow']);
    // Named on both sides, so the log says what actually happened in the slot.
    expect(log.get('2026-09-02')?.replaced).toEqual(['Morning flow → Ten-minute reset']);
    expect(log.get('2026-09-02')?.skipped).toEqual([]);
  });

  it('reads as a sentence when the substitute has since been deleted', () => {
    const log = routineLogByDate([
      { ...morning, swapLog: logSwap(undefined, 'gone', '2026-09-02') },
    ]);
    expect(log.get('2026-09-02')?.replaced).toEqual(['Morning flow → a routine since deleted']);
  });

  it('files several routines under the same day without clobbering each other', () => {
    const log = routineLogByDate([
      { ...morning, completedDates: ['2026-09-02'] },
      { ...reset, completedDates: ['2026-09-02'] },
    ]);
    expect(log.get('2026-09-02')?.completed).toEqual(['Morning flow', 'Ten-minute reset']);
  });

  it('has nothing to say about a day with no routine outcomes', () => {
    expect(routineLogByDate([morning]).get('2026-09-02')).toBeUndefined();
  });
});
