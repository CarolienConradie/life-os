import { useRoutinesStore } from '@/store/routinesStore';
import type { Routine } from '@/types';

import { todayISO } from './date';
import { routineRunLog } from './routineRunLog';
import { parseSkipLog, SKIP_NOTE_MAX, skipNoteOn, withSkipNote } from './routineSkip';

function routine(patch: Partial<Routine> = {}): Routine {
  return {
    id: 'r1',
    userId: 'local',
    name: 'Morning flow',
    type: 'morning',
    days: [],
    steps: [{ id: 'wake', title: 'Wake', durationMinutes: 3 }],
    completedStepIds: [],
    lastCompletedOn: todayISO(),
    active: true,
    createdAt: '2026-10-01T05:00:00.000Z',
    updatedAt: '2026-10-01T05:00:00.000Z',
    ...patch,
  } as Routine;
}

describe('the skip log', () => {
  it('reads back dated reasons and notes, and drops anything else', () => {
    expect(
      parseSkipLog([
        { date: '2026-10-12', reason: 'ill', note: '  head cold ' },
        { date: '2026-10-13', reason: 'bored' },
        { date: 'yesterday', reason: 'ill' },
        { date: '2026-10-14', note: 'x'.repeat(400) },
        'nonsense',
      ]),
    ).toEqual([
      { date: '2026-10-12', reason: 'ill', note: 'head cold' },
      { date: '2026-10-14', note: 'x'.repeat(SKIP_NOTE_MAX) },
    ]);
    expect(parseSkipLog(null)).toBeUndefined();
    expect(parseSkipLog([])).toBeUndefined();
  });

  it('sets a day’s reason, replaces it, and takes it out when nothing is left', () => {
    let log = withSkipNote(undefined, '2026-10-12', { reason: 'ill' });
    log = withSkipNote(log, '2026-10-10', { reason: 'forgot' });
    expect(log.map((e) => e.date)).toEqual(['2026-10-10', '2026-10-12']);
    log = withSkipNote(log, '2026-10-12', { reason: 'no_time', note: ' ran late ' });
    expect(log[1]).toEqual({ date: '2026-10-12', reason: 'no_time', note: 'ran late' });
    expect(withSkipNote(log, '2026-10-12', { note: '  ' })).toEqual([
      { date: '2026-10-10', reason: 'forgot' },
    ]);
  });
});

describe('the store', () => {
  it('records why today’s skip happened, and an undone skip takes its reason with it', async () => {
    const today = todayISO();
    useRoutinesStore.setState({ routines: [routine()], loaded: true });
    // Not skipped: nothing to give a reason for.
    await useRoutinesStore.getState().setSkipReason('r1', today, { reason: 'ill' });
    expect(useRoutinesStore.getState().routines[0]!.skipLog).toBeUndefined();

    await useRoutinesStore.getState().skipToday('r1');
    await useRoutinesStore.getState().setSkipReason('r1', today, { reason: 'ill', note: 'cold' });
    expect(skipNoteOn(useRoutinesStore.getState().routines[0]!, today)).toEqual({
      date: today,
      reason: 'ill',
      note: 'cold',
    });

    await useRoutinesStore.getState().unskipToday('r1');
    expect(skipNoteOn(useRoutinesStore.getState().routines[0]!, today)).toBeUndefined();
  });
});

describe('the routine’s last runs', () => {
  it('say why a skipped day was skipped', () => {
    const r = routine({
      createdAt: '2026-10-10T05:00:00.000Z',
      skippedDates: ['2026-10-12', '2026-10-13'],
      skipLog: [{ date: '2026-10-12', reason: 'travelling' }],
    });
    const rows = routineRunLog(r, [r], '2026-10-14');
    expect(rows.find((x) => x.date === '2026-10-12')!.skipNote).toEqual({
      date: '2026-10-12',
      reason: 'travelling',
    });
    expect(rows.find((x) => x.date === '2026-10-13')!.skipNote).toBeUndefined();
  });
});
