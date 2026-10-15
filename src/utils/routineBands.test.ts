import type { Routine, RoutineStepEvent } from '@/types';

import { routineBands, UNKNOWN_LENGTH_MINUTES } from './routineBands';

const TODAY = '2026-10-15';
const PAST = '2026-10-13';
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00`).toISOString();
const ms = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00`).getTime();
const ev = (
  date: string,
  stepId: string,
  hhmm: string,
  status: RoutineStepEvent['status'] = 'completed',
): RoutineStepEvent => ({ date, stepId, status, at: at(date, hhmm) });

/** 07:00, 3 + 15 + 15 minutes. */
function routine(patch: Partial<Routine> = {}): Routine {
  return {
    id: 'r1',
    userId: 'local',
    name: 'Morning flow',
    type: 'morning',
    days: [],
    startTime: '07:00',
    steps: [
      { id: 'wake', title: 'Wake', durationMinutes: 3 },
      { id: 'stretch', title: 'Stretch', durationMinutes: 15, emoji: '🤸' },
      { id: 'shower', title: 'Shower', durationMinutes: 15 },
    ],
    completedStepIds: [],
    lastCompletedOn: TODAY,
    active: true,
    createdAt: '2026-10-01T05:00:00.000Z',
    updatedAt: '2026-10-01T05:00:00.000Z',
    ...patch,
  } as Routine;
}

const band = (r: Routine, date = TODAY, now = ms(TODAY, '06:00'), all: Routine[] = [r]) =>
  routineBands(all, date, now, TODAY).find((b) => b.routine.id === r.id);

describe('a band before it runs', () => {
  it('is the day’s plan: its start, and the length of the steps it asks for', () => {
    const b = band(routine())!;
    expect(b).toMatchObject({ startMinutes: 7 * 60, durationMinutes: 33, source: 'plan' });
    expect(b.caption).toBeUndefined();
    expect(b.segments.map((s) => [s.title, s.minutes, s.state])).toEqual([
      ['Wake', 3, 'open'],
      ['Stretch', 15, 'open'],
      ['Shower', 15, 'open'],
    ]);
    expect(b.segments[1]!.emoji).toBe('🤸');
  });

  it('is short and says so with no length to give, rather than guessing 45 minutes', () => {
    const r = routine({ steps: [{ id: 'a', title: 'A' }] });
    expect(band(r)).toMatchObject({
      durationMinutes: UNKNOWN_LENGTH_MINUTES,
      lengthUnknown: true,
      caption: 'length not set',
      segments: [],
    });
  });

  it('draws no steps when one of them has no length', () => {
    const r = routine({
      steps: [
        { id: 'a', title: 'A', durationMinutes: 10 },
        { id: 'b', title: 'B' },
      ],
    });
    expect(band(r)!.segments).toEqual([]);
    expect(band(r)!.durationMinutes).toBe(10);
  });
});

describe('a band once run', () => {
  it('is the run on a past day: its recorded start and its real length', () => {
    const r = routine({
      startLog: [{ date: PAST, at: at(PAST, '07:40') }],
      completedDates: [PAST],
      stepLog: [
        ev(PAST, 'wake', '07:43'),
        ev(PAST, 'stretch', '07:44', 'skipped'),
        ev(PAST, 'shower', '08:01'),
      ],
    });
    const b = band(r, PAST)!;
    expect(b).toMatchObject({
      startMinutes: 7 * 60 + 40,
      durationMinutes: 21,
      source: 'run',
      caption: 'Done · 21 min',
    });
    expect(b.segments.map((s) => s.state)).toEqual(['done', 'skipped', 'done']);
  });

  it('runs to the last step decided when it didn’t finish', () => {
    const r = routine({
      startLog: [{ date: PAST, at: at(PAST, '07:10') }],
      stepLog: [ev(PAST, 'wake', '07:14')],
    });
    expect(band(r, PAST)).toMatchObject({
      startMinutes: 7 * 60 + 10,
      durationMinutes: 4,
      caption: 'Begun, not finished',
    });
  });

  it('grows to where the clock says it ends while under way today', () => {
    // Started 07:20; Wake done 07:23; at 07:30 Stretch has 8 left, then Shower.
    const r = routine({
      startLog: [{ date: TODAY, at: at(TODAY, '07:20') }],
      completedStepIds: ['wake'],
      stepLog: [ev(TODAY, 'wake', '07:23')],
    });
    expect(band(r, TODAY, ms(TODAY, '07:30'))).toMatchObject({
      startMinutes: 7 * 60 + 20,
      durationMinutes: 33,
      source: 'running',
      caption: 'Started 7:20 AM',
    });
  });
});

describe('a run left hours ago today', () => {
  it('ends at its last decision, not stretched to now', () => {
    const r = routine({
      startLog: [{ date: TODAY, at: at(TODAY, '07:05') }],
      completedStepIds: ['wake'],
      stepLog: [ev(TODAY, 'wake', '07:09')],
    });
    expect(band(r, TODAY, ms(TODAY, '12:40'))).toMatchObject({
      startMinutes: 7 * 60 + 5,
      durationMinutes: 4,
      source: 'run',
      caption: 'Started 7:05 AM',
    });
  });
});

describe('which routines are on the day', () => {
  it('leaves out a skipped day, and an on-demand routine unless it stood in', () => {
    expect(band(routine({ skippedDates: [TODAY] }))).toBeUndefined();
    const reset = routine({ id: 'reset', name: 'Ten-minute reset', onDemand: true });
    expect(band(reset)).toBeUndefined();
    const morning = routine({
      swapLog: [{ date: TODAY, withRoutineId: 'reset', at: at(TODAY, '06:50') }],
    });
    const all = [morning, reset];
    expect(band(reset, TODAY, ms(TODAY, '06:55'), all)!.caption).toBe('instead of Morning flow');
    expect(band(morning, TODAY, ms(TODAY, '06:55'), all)!.caption).toBe('Ten-minute reset instead');
  });
});
