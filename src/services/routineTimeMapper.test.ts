import type { Routine } from '@/types';
import type { RoutineRow } from '@/types/database';

import { mapRoutine } from './mappers';
import { routinesService } from './routinesService';

/**
 * A routine's own time (migration 0061): read when there, and — the part that
 * keeps a client ahead of its migration safe — never named on a write that
 * doesn't set one.
 */

const mockInserted: Record<string, unknown>[] = [];
const mockUpdated: Record<string, unknown>[] = [];

jest.mock('./supabase', () => ({
  supabase: {
    from: () => ({
      insert: (payload: Record<string, unknown>) => {
        mockInserted.push(payload);
        return {
          select: () => ({ single: async () => ({ data: { ...payload }, error: null }) }),
        };
      },
    }),
  },
}));

jest.mock('./conditionalUpdate', () => ({
  updateIfNotStale: async (_table: string, _id: string, payload: Record<string, unknown>) => {
    mockUpdated.push(payload);
    return { row: { ...mockBaseRow(), ...payload }, applied: true };
  },
}));

function mockBaseRow(over: Partial<RoutineRow> = {}): RoutineRow {
  return {
    id: 'r1',
    user_id: 'u',
    name: 'Morning flow',
    type: 'morning',
    days: [],
    steps: [],
    completed_step_ids: [],
    skipped_step_ids: [],
    step_log: [],
    start_log: [],
    swap_log: [],
    last_completed_on: null,
    skipped_on: null,
    skipped_dates: [],
    completed_dates: [],
    started_at: null,
    backup_routine_id: null,
    duration_minutes: null,
    active: true,
    created_at: '2026-10-01T08:00:00.000Z',
    updated_at: '2026-10-01T08:00:00.000Z',
    ...over,
  };
}

beforeEach(() => {
  mockInserted.length = 0;
  mockUpdated.length = 0;
});

describe('a routine’s own time', () => {
  it('reads a start time and a done-by, and a row from before 0061 as having neither', () => {
    expect(mapRoutine(mockBaseRow({ start_time: '06:45' })).startTime).toBe('06:45');
    expect(mapRoutine(mockBaseRow({ done_by: '08:00' })).doneBy).toBe('08:00');
    const before = mapRoutine(mockBaseRow());
    expect(before.startTime).toBeUndefined();
    expect(before.doneBy).toBeUndefined();
  });

  it('creates a routine with no time without naming the new columns', async () => {
    await routinesService.create(mapRoutine(mockBaseRow()) as Routine);
    expect(mockInserted[0]).not.toHaveProperty('start_time');
    expect(mockInserted[0]).not.toHaveProperty('done_by');
    await routinesService.create({ ...mapRoutine(mockBaseRow()), doneBy: '08:00' });
    expect(mockInserted[1]).toMatchObject({ done_by: '08:00' });
  });

  it('reads on demand (0062), and names it on a write only when it is or was', async () => {
    expect(mapRoutine(mockBaseRow({ on_demand: true })).onDemand).toBe(true);
    expect(mapRoutine(mockBaseRow({ on_demand: false })).onDemand).toBeUndefined();
    expect(mapRoutine(mockBaseRow()).onDemand).toBeUndefined();
    await routinesService.create(mapRoutine(mockBaseRow()) as Routine);
    expect(mockInserted[0]).not.toHaveProperty('on_demand');
    await routinesService.create({ ...mapRoutine(mockBaseRow()), onDemand: true });
    expect(mockInserted[1]).toMatchObject({ on_demand: true });
    await routinesService.update('r1', { name: 'Renamed' });
    expect(mockUpdated[0]).not.toHaveProperty('on_demand');
    await routinesService.update('r1', { onDemand: false });
    expect(mockUpdated[1]).toMatchObject({ on_demand: false });
  });

  it('reads its reminder (0063), and names it on a write only when it has one', async () => {
    expect(
      mapRoutine(mockBaseRow({ reminder: { enabled: true, leadMinutes: 10 } })).reminder,
    ).toEqual({ enabled: true, leadMinutes: 10 });
    expect(mapRoutine(mockBaseRow()).reminder).toBeUndefined();
    await routinesService.create(mapRoutine(mockBaseRow()) as Routine);
    expect(mockInserted[0]).not.toHaveProperty('reminder');
    await routinesService.update('r1', { name: 'Renamed' });
    expect(mockUpdated[0]).not.toHaveProperty('reminder');
    await routinesService.update('r1', { reminder: { enabled: false, leadMinutes: 0 } });
    expect(mockUpdated[1]).toMatchObject({ reminder: { enabled: false, leadMinutes: 0 } });
  });

  it('reads why it was skipped (0064), and names it on a write only when there is one', async () => {
    expect(
      mapRoutine(mockBaseRow({ skip_log: [{ date: '2026-10-12', reason: 'ill' }] })).skipLog,
    ).toEqual([{ date: '2026-10-12', reason: 'ill' }]);
    expect(mapRoutine(mockBaseRow()).skipLog).toBeUndefined();
    await routinesService.create(mapRoutine(mockBaseRow()) as Routine);
    expect(mockInserted[0]).not.toHaveProperty('skip_log');
    await routinesService.update('r1', { name: 'Renamed' });
    expect(mockUpdated[0]).not.toHaveProperty('skip_log');
    await routinesService.update('r1', { skipLog: [] });
    expect(mockUpdated[1]).toMatchObject({ skip_log: null });
  });

  it('names them on an update only when the edit sets or clears one', async () => {
    await routinesService.update('r1', { name: 'Renamed' });
    expect(mockUpdated[0]).not.toHaveProperty('start_time');
    await routinesService.update('r1', { startTime: undefined, doneBy: '08:00' });
    expect(mockUpdated[1]).toMatchObject({ start_time: null, done_by: '08:00' });
  });
});
