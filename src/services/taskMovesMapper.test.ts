import type { Task } from '@/types';
import type { TaskRow } from '@/types/database';

import { mapTask } from './mappers';
import { tasksService } from './tasksService';

/** Moves (migration 0066): read when there, and never named on a write that
 *  doesn't set them — what keeps a task never moved syncing before 0066. */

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

function mockBaseRow(over: Partial<TaskRow> = {}): TaskRow {
  return {
    id: 't1',
    user_id: 'u',
    title: 'Book the dentist',
    description: null,
    category: 'health',
    priority: 'none',
    recurrence: 'none',
    due_date: '2026-10-20',
    completed: false,
    completed_at: null,
    completion_log: [],
    steps: [],
    due_time: null,
    reminder_enabled: false,
    recurrence_days: [],
    tags: [],
    estimate_minutes: null,
    recurrence_anchor_day: null,
    overrides: {},
    sort_index: null,
    created_at: '2026-10-01T08:00:00.000Z',
    updated_at: '2026-10-01T08:00:00.000Z',
    ...over,
  };
}

beforeEach(() => {
  mockInserted.length = 0;
  mockUpdated.length = 0;
});

describe('a task’s moves (0066)', () => {
  const move = { field: 'due', from: '2026-10-13', to: '2026-10-20', at: '2026-10-13T19:00:00Z' };

  it('reads them, keeping only whole ones, and a row from before 0066 as none', () => {
    expect(
      mapTask(mockBaseRow({ moves: [move, { field: 'later', from: 'x', at: 'y' }, 'junk'] })).moves,
    ).toEqual([move]);
    expect(mapTask(mockBaseRow()).moves).toBeUndefined();
    expect(mapTask(mockBaseRow({ moves: null })).moves).toBeUndefined();
  });

  it('names them on create and update only when there are some, or an edit sets them', async () => {
    await tasksService.create(mapTask(mockBaseRow()) as Task);
    expect(mockInserted[0]).not.toHaveProperty('moves');
    await tasksService.create({ ...mapTask(mockBaseRow()), moves: [move as never] });
    expect(mockInserted[1]).toMatchObject({ moves: [move] });
    await tasksService.update('t1', { title: 'Renamed' });
    expect(mockUpdated[0]).not.toHaveProperty('moves');
    await tasksService.update('t1', { moves: undefined });
    expect(mockUpdated[1]).toMatchObject({ moves: [] });
  });
});
