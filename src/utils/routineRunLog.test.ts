import type { Routine, RoutineStepEvent } from '@/types';

import { buildRoutineFindings } from './analytics/routines';
import { routineRunLog, routinesFor } from './routineRunLog';

const TODAY = '2026-10-14';
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00`).toISOString();
const event = (
  date: string,
  stepId: string,
  hhmm: string,
  status: RoutineStepEvent['status'] = 'completed',
): RoutineStepEvent => ({ date, stepId, status, at: at(date, hhmm) });

function routine(id: string, patch: Partial<Routine> = {}): Routine {
  return {
    id,
    userId: 'local',
    name: id === 'morning' ? 'Morning flow' : id === 'reset' ? 'Ten-minute reset' : id,
    type: 'morning',
    days: [],
    steps: [
      { id: 'wake', title: 'Wake', durationMinutes: 3 },
      { id: 'stretch', title: 'Stretch', durationMinutes: 15 },
      { id: 'shower', title: 'Shower', durationMinutes: 15 },
    ],
    completedStepIds: [],
    active: true,
    createdAt: '2026-10-08T05:00:00.000Z',
    updatedAt: '2026-10-08T05:00:00.000Z',
    ...patch,
  } as Routine;
}

// Six days of a daily morning, 9–14 October.
const morning = routine('morning', {
  startLog: [
    { date: '2026-10-13', at: at('2026-10-13', '07:05') },
    { date: '2026-10-12', at: at('2026-10-12', '07:20') },
  ],
  completedDates: ['2026-10-13'],
  stepLog: [
    event('2026-10-13', 'wake', '07:08'),
    event('2026-10-13', 'stretch', '07:09', 'skipped'),
    event('2026-10-13', 'shower', '07:30'),
    event('2026-10-12', 'wake', '07:24'),
  ],
  skippedDates: ['2026-10-11'],
  swapLog: [{ date: '2026-10-10', withRoutineId: 'reset', at: at('2026-10-10', '07:00') }],
});
const reset = routine('reset', { days: [6] });
const other = routine('other', { name: 'Wind-down', type: 'evening' });

describe('routineRunLog', () => {
  const rows = routineRunLog(morning, [morning, reset, other], TODAY);

  it('lists each day it was due, newest first, the empty ones too', () => {
    expect(rows.map((r) => [r.date, r.outcome])).toEqual([
      ['2026-10-14', 'pending'],
      ['2026-10-13', 'finished'],
      ['2026-10-12', 'started'],
      ['2026-10-11', 'skipped'],
      ['2026-10-10', 'replaced'],
      ['2026-10-09', 'untouched'],
      ['2026-10-08', 'untouched'],
    ]);
  });

  it('gives a finished run its start, length and the steps set aside', () => {
    expect(rows[1]).toMatchObject({ startedTime: '07:05', minutes: 25, setAside: ['Stretch'] });
  });

  it('says where a stopped run stopped, and gives it no length', () => {
    expect(rows[2]).toMatchObject({ startedTime: '07:20', stoppedAtStep: 2, setAside: [] });
    expect(rows[2]!.minutes).toBeUndefined();
  });

  it('names what ran instead, and what a stand-in stood in for', () => {
    expect(rows[4]!.substituteName).toBe('Ten-minute reset');
    const resetRows = routineRunLog(reset, [morning, reset, other], TODAY);
    expect(resetRows.find((r) => r.date === '2026-10-10')).toMatchObject({
      standIn: true,
      standingInForName: 'Morning flow',
    });
  });

  it('keeps to the last `count`', () => {
    expect(routineRunLog(morning, [morning, reset], TODAY, 3)).toHaveLength(3);
  });
});

describe('routinesFor', () => {
  it('is the routine and those its days involve, so its findings match Analytics', () => {
    const all = [morning, reset, other];
    expect(routinesFor(morning, all).map((r) => r.id)).toEqual(['morning', 'reset']);
    expect(routinesFor(reset, all).map((r) => r.id)).toEqual(['morning', 'reset']);
    const mine = (rs: Routine[]) =>
      buildRoutineFindings(rs, 28, TODAY)
        .filter((f) => f.id.endsWith('-morning'))
        .map((f) => [f.id, f.n, f.statement]);
    expect(mine(routinesFor(morning, all))).toEqual(mine(all));
  });
});
