import type { Task } from '@/types';
import type { TaskRow } from '@/types/database';

import { mapTask } from './mappers';
import { tasksService } from './tasksService';

/** Steps in the `steps` JSONB column, which was always there: read, and
 *  written only when a task has them or an edit changes them. */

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
    title: 'Plan the weekend away',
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

describe('a task’s steps', () => {
  it('reads them, keeping only ones with an id and a title', () => {
    const task = mapTask(
      mockBaseRow({
        steps: [
          { id: 'a', title: 'Book the cabin', doneOn: '2026-10-20' },
          { id: 'b', title: 'Ask about the dog', completed: true },
          { title: 'no id' },
          'junk',
        ],
      }),
    );
    expect(task.steps).toEqual([
      { id: 'a', title: 'Book the cabin', doneOn: '2026-10-20' },
      { id: 'b', title: 'Ask about the dog' },
    ]);
    expect(mapTask(mockBaseRow()).steps).toBeUndefined();
  });

  it('writes them on create only when there are some', async () => {
    await tasksService.create(mapTask(mockBaseRow()) as Task);
    expect(mockInserted[0]).not.toHaveProperty('steps');
    const steps = [{ id: 'a', title: 'Book the cabin' }];
    await tasksService.create({ ...mapTask(mockBaseRow()), steps });
    expect(mockInserted[1]).toMatchObject({ steps });
  });

  it('writes them on an update that changes them, and clears them as []', async () => {
    await tasksService.update('t1', { title: 'Renamed' });
    expect(mockUpdated[0]).not.toHaveProperty('steps');
    await tasksService.update('t1', { steps: undefined });
    expect(mockUpdated[1]).toMatchObject({ steps: [] });
  });
});

describe('a task’s repeat rule (0067)', () => {
  it('reads a whole rule, and nothing from one that isn’t', () => {
    const rule = { freq: 'month', every: 1, start: '2026-10-31', monthDay: -1, count: 12 };
    expect(
      mapTask(mockBaseRow({ recurrence: 'monthly', recurrence_rule: rule })).recurrenceRule,
    ).toEqual(rule);
    expect(
      mapTask(mockBaseRow({ recurrence_rule: { freq: 'hour', every: 1, start: 'x' } }))
        .recurrenceRule,
    ).toBeUndefined();
    expect(
      mapTask(mockBaseRow({ recurrence_rule: { freq: 'day', every: 0, start: 'x' } }))
        .recurrenceRule,
    ).toBeUndefined();
    expect(mapTask(mockBaseRow()).recurrenceRule).toBeUndefined();
  });

  it('names it on a write only when there is one, or an edit sets it', async () => {
    await tasksService.create(mapTask(mockBaseRow()) as Task);
    expect(mockInserted[0]).not.toHaveProperty('recurrence_rule');
    await tasksService.update('t1', { title: 'Renamed' });
    expect(mockUpdated[0]).not.toHaveProperty('recurrence_rule');
    await tasksService.update('t1', { recurrenceRule: undefined });
    expect(mockUpdated[1]).toMatchObject({ recurrence_rule: null });
  });
});

describe('a task’s reminders (0068)', () => {
  it('reads whole ones, and none from an empty or broken list', () => {
    const reminders = [
      { kind: 'before', minutes: 15 },
      { kind: 'dayBefore', at: '18:00' },
      { kind: 'once', at: '2026-10-21T17:00:00.000Z' },
    ];
    expect(
      mapTask(
        mockBaseRow({
          reminders: [
            ...reminders,
            { kind: 'before', minutes: -5 },
            { kind: 'dayBefore', at: '6pm' },
          ],
        }),
      ).reminders,
    ).toEqual(reminders);
    expect(mapTask(mockBaseRow({ reminders: [] })).reminders).toBeUndefined();
    expect(mapTask(mockBaseRow()).reminders).toBeUndefined();
  });

  it('names them on a write only when there are some, or an edit sets them', async () => {
    await tasksService.create(mapTask(mockBaseRow({ reminder_enabled: true })) as Task);
    expect(mockInserted[0]).not.toHaveProperty('reminders');
    await tasksService.update('t1', { reminderEnabled: true });
    expect(mockUpdated[0]).not.toHaveProperty('reminders');
    await tasksService.update('t1', { reminders: undefined });
    expect(mockUpdated[1]).toMatchObject({ reminders: null });
  });
});

describe('a task’s section (0069)', () => {
  it('reads it, and none from an empty one', () => {
    expect(mapTask(mockBaseRow({ section: 'Buy' })).section).toBe('Buy');
    expect(mapTask(mockBaseRow({ section: '' })).section).toBeUndefined();
    expect(mapTask(mockBaseRow()).section).toBeUndefined();
  });

  it('names it on a write only when in one, or an edit sets it', async () => {
    await tasksService.create(mapTask(mockBaseRow()) as Task);
    expect(mockInserted[0]).not.toHaveProperty('section');
    await tasksService.create({ ...mapTask(mockBaseRow()), section: 'Buy' });
    expect(mockInserted[1]).toMatchObject({ section: 'Buy' });
    await tasksService.update('t1', { title: 'Renamed' });
    expect(mockUpdated[0]).not.toHaveProperty('section');
    await tasksService.update('t1', { section: undefined });
    expect(mockUpdated[1]).toMatchObject({ section: null });
  });
});
