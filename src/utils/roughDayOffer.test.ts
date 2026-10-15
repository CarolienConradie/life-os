import type { Routine, RoutineStart, RoutineStepEvent } from '@/types';

import { roughDayOffer } from './roughDayOffer';

const DAY = '2026-10-14';
const at = (hhmm: string) => new Date(`${DAY}T${hhmm}:00`).toISOString();
const t = (hhmm: string) => new Date(`${DAY}T${hhmm}:00`).getTime();

/** A 33-minute morning, 18 of it essential, starting at 07:00. */
function routine(start: Partial<RoutineStart> | null, patch: Partial<Routine> = {}): Routine {
  return {
    id: 'r1',
    userId: 'local',
    name: 'Morning flow',
    type: 'morning',
    days: [],
    startTime: '07:00',
    steps: [
      { id: 'wake', title: 'Wake', durationMinutes: 3, essential: true },
      { id: 'stretch', title: 'Stretch', durationMinutes: 15 },
      { id: 'shower', title: 'Shower', durationMinutes: 15, essential: true },
    ],
    completedStepIds: [],
    lastCompletedOn: DAY,
    startLog: start ? [{ date: DAY, at: at('07:00'), ...start }] : [],
    active: true,
    createdAt: '2026-01-01T06:00:00.000Z',
    updatedAt: '2026-01-01T06:00:00.000Z',
    ...patch,
  } as Routine;
}

const offer = (r: Routine, hhmm: string, planB = false) =>
  roughDayOffer(r, { now: t(hhmm), date: DAY, planB });

describe('opening a routine after its start', () => {
  it('says nothing inside the quarter hour', () => {
    expect(offer(routine(null), '07:14')).toBeNull();
  });

  it('offers essentials once it is 15 minutes behind', () => {
    expect(offer(routine(null), '07:20')).toEqual({
      reason: 'behind',
      headline: 'Running 20 min behind',
      essentials: { minutes: 18 },
    });
  });

  it('counts from the first minute against a done-by', () => {
    // 33 minutes done by 07:33 starts at 07:00; at 07:03 starting now finishes 07:36.
    const r = routine(null, { startTime: undefined, doneBy: '07:33' });
    expect(offer(r, '07:03')?.headline).toBe('Running 3 min behind');
  });

  it('says nothing hours away from the plan', () => {
    expect(offer(routine(null), '13:00')).toBeNull();
  });

  it('says nothing against a time nobody chose', () => {
    // No start, no done-by, no step times: the morning type's default places it.
    expect(offer(routine(null, { startTime: undefined }), '07:40')).toBeNull();
  });

  it('counts a step’s own time as a chosen one', () => {
    const r = routine(null, {
      startTime: undefined,
      steps: [
        { id: 'wake', title: 'Wake', durationMinutes: 3, essential: true, timeBlock: '06:30' },
        { id: 'stretch', title: 'Stretch', durationMinutes: 15 },
      ],
    });
    expect(offer(r, '06:50')?.headline).toBe('Running 20 min behind');
  });
});

describe('what it offers', () => {
  it('is not shown when there is nothing to offer but keeping going', () => {
    const r = routine(null, { steps: [{ id: 'wake', title: 'Wake', durationMinutes: 3 }] });
    expect(offer(r, '07:30')).toBeNull();
    expect(offer(r, '07:30', true)).toMatchObject({ essentials: null });
  });

  it('leaves essentials out once nothing is left for it to set aside', () => {
    const r = routine(null, { skippedStepIds: ['stretch'] });
    expect(offer(r, '07:30')).toBeNull();
    expect(offer(r, '07:30', true)?.essentials).toBeNull();
  });
});

describe('a run under way', () => {
  it('speaks up when it is heading past its done-by', () => {
    // Started 07:00, Wake done 07:10; at 07:12 Stretch has 13 left, then
    // Shower's 15: it lands 07:40.
    const r = routine(
      {},
      {
        startTime: undefined,
        doneBy: '07:35',
        completedStepIds: ['wake'],
        stepLog: [{ date: DAY, stepId: 'wake', status: 'completed', at: at('07:10') }],
      },
    );
    expect(offer(r, '07:12')).toEqual({
      reason: 'pastDoneBy',
      headline: 'Finishing 5 min past 7:35 AM',
      // Shower alone, still to come.
      essentials: { minutes: 15 },
    });
  });

  it('without a done-by, waits until it is 15 minutes past the plan', () => {
    // Plan ends 07:33. Started at 07:12: lands 07:45, 12 past.
    const late = (hhmm: string) => routine({ at: at(hhmm) });
    expect(offer(late('07:12'), '07:12')).toBeNull();
    expect(offer(late('07:20'), '07:20')?.headline).toBe('Running 20 min behind');
  });

  it('keeps quiet while paused or long since walked away from', () => {
    const paused = routine({ at: at('07:20'), pauses: [{ from: at('07:21') }] });
    expect(offer(paused, '07:30')).toBeNull();
    const left = routine({ at: at('07:20') });
    expect(offer(left, '09:30')).toBeNull();
  });
});

describe('two steps set aside in a row', () => {
  const skip = (stepId: string, hhmm: string): RoutineStepEvent => ({
    date: DAY,
    stepId,
    status: 'skipped',
    at: at(hhmm),
  });
  const fourSteps = [
    { id: 'a', title: 'A', durationMinutes: 2, essential: true },
    { id: 'b', title: 'B', durationMinutes: 2 },
    { id: 'c', title: 'C', durationMinutes: 2 },
    { id: 'd', title: 'D', durationMinutes: 2, essential: true },
    { id: 'e', title: 'E', durationMinutes: 2 },
  ];

  it('offers the way through after the second', () => {
    const r = routine(
      {},
      {
        steps: fourSteps,
        skippedStepIds: ['a', 'b'],
        stepLog: [skip('a', '07:01'), skip('b', '07:02')],
      },
    );
    expect(offer(r, '07:03')).toMatchObject({
      reason: 'skips',
      headline: 'Two steps set aside in a row',
    });
  });

  it('does not count one skip after a step done', () => {
    const r = routine(
      {},
      {
        steps: fourSteps,
        completedStepIds: ['a'],
        skippedStepIds: ['b'],
        stepLog: [
          { date: DAY, stepId: 'a', status: 'completed', at: at('07:01') },
          skip('b', '07:02'),
        ],
      },
    );
    expect(offer(r, '07:03', true)).toBeNull();
  });

  it('reads essentials only setting steps aside together as one choice', () => {
    const r = routine(
      {},
      {
        steps: fourSteps,
        skippedStepIds: ['b', 'c', 'e'],
        stepLog: [skip('b', '07:01'), skip('c', '07:01'), skip('e', '07:01')],
      },
    );
    expect(offer(r, '07:02', true)).toBeNull();
  });
});
