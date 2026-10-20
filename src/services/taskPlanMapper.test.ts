import type { Task } from '@/types';
import type { TaskRow } from '@/types/database';

import { mapTask } from './mappers';
import { tasksService } from './tasksService';

/**
 * A plan and Someday (migration 0065): read when there, and — what keeps a
 * client ahead of its migration safe — never named on a write that doesn't
 * set or clear one.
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

function mockBaseRow(over: Partial<TaskRow> = {}): TaskRow {
  return {
    id: 't1',
    user_id: 'u',
    title: 'Reply to the school email',
    description: null,
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    due_date: null,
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

describe('a task’s plan and Someday (0065)', () => {
  it('reads them, and a row from before 0065 as neither', () => {
    expect(mapTask(mockBaseRow({ planned_on: '2026-10-20' })).plannedOn).toBe('2026-10-20');
    expect(mapTask(mockBaseRow({ someday: true })).someday).toBe(true);
    const before = mapTask(mockBaseRow());
    expect(before.plannedOn).toBeUndefined();
    expect(before.someday).toBeUndefined();
    expect(mapTask(mockBaseRow({ someday: false })).someday).toBeUndefined();
  });

  it('creates a task with neither without naming the new columns', async () => {
    await tasksService.create(mapTask(mockBaseRow()) as Task);
    expect(mockInserted[0]).not.toHaveProperty('planned_on');
    expect(mockInserted[0]).not.toHaveProperty('someday');
    await tasksService.create({ ...mapTask(mockBaseRow()), plannedOn: '2026-10-20' });
    expect(mockInserted[1]).toMatchObject({ planned_on: '2026-10-20' });
    await tasksService.create({ ...mapTask(mockBaseRow()), someday: true });
    expect(mockInserted[2]).toMatchObject({ someday: true });
  });

  it('names them on an update only when the edit sets or clears one', async () => {
    await tasksService.update('t1', { title: 'Renamed' });
    expect(mockUpdated[0]).not.toHaveProperty('planned_on');
    expect(mockUpdated[0]).not.toHaveProperty('someday');
    await tasksService.update('t1', { plannedOn: undefined });
    expect(mockUpdated[1]).toMatchObject({ planned_on: null });
    await tasksService.update('t1', { someday: false });
    expect(mockUpdated[2]).toMatchObject({ someday: false });
  });
});
