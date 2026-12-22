import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * The one policy every id-keyed slice follows, checked against each of them.
 *
 * Supabase is faked at the client, not at the entity services, so the errors
 * the policy has to recognise are the ones the services really throw. A mock of
 * the service is what hid the first bug here: it threw PostgREST's wording,
 * while `updateIfNotStale` throws its own.
 */

const mockUid = '11111111-1111-4111-8111-111111111111';

type Row = Record<string, unknown> & { id: string };
const mockDb: Record<string, Row[]> = {};
let mockOffline = false;
/** Resolved by hand, to act while an insert or a list is on the wire. */
let mockHoldInsert: Promise<void> | null = null;
let mockHoldList: Promise<void> | null = null;

jest.mock('@/services/supabase', () => {
  const offline = () => ({ data: null, error: { message: 'Failed to fetch' } });
  const from = (table: string) => {
    const rows = () => (mockDb[table] ??= []);
    const query = (verb: 'select' | 'update' | 'delete' | 'insert', body?: Row) => {
      const filters: ((r: Row) => boolean)[] = [];
      const hit = () => rows().filter((r) => filters.every((f) => f(r)));
      const run = async () => {
        if (mockOffline) return offline();
        if (verb === 'insert') {
          const held = mockHoldInsert;
          mockHoldInsert = null;
          if (held) await held;
          if (rows().some((r) => r.id === body!.id)) {
            return {
              data: null,
              error: { message: 'duplicate key value violates unique constraint' },
            };
          }
          rows().push({ ...body! });
          return { data: [{ ...body! }], error: null };
        }
        const found = hit();
        if (verb === 'update') found.forEach((r) => Object.assign(r, body));
        if (verb === 'delete') mockDb[table] = rows().filter((r) => !found.includes(r));
        // The answer is what was there when it was asked for.
        const data = found.map((r) => ({ ...r }));
        if (verb === 'select' && mockHoldList) await mockHoldList;
        return { data, count: data.length, error: null };
      };
      const one = async () => {
        const { data, error } = await run();
        return { data: data?.[0] ?? null, error };
      };
      const q = {
        eq: (col: string, v: unknown) => (filters.push((r) => r[col] === v), q),
        match: (key: Row) => (
          filters.push((r) => Object.keys(key).every((c) => r[c] === key[c])),
          q
        ),
        lt: (col: string, v: string) => (filters.push((r) => String(r[col]) < v), q),
        lte: (col: string, v: string) => (filters.push((r) => String(r[col]) <= v), q),
        select: () => q,
        order: () => q,
        limit: () => q,
        range: () => q,
        single: one,
        maybeSingle: one,
        then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => run().then(ok, no),
      };
      return q;
    };
    return {
      select: () => query('select'),
      insert: (body: Row) => query('insert', body),
      update: (body: Row) => query('update', body),
      delete: () => query('delete'),
    };
  };
  return { isSupabaseConfigured: true, supabase: { from } };
});
jest.mock('@/services/sentry', () => ({ captureException: jest.fn() }));
jest.mock('@/services/realtimeSync', () => ({ startRealtime: jest.fn(), stopRealtime: jest.fn() }));
jest.mock('./authStore', () => ({
  useAuthStore: { getState: () => ({ session: { user: { id: mockUid } }, profile: null }) },
}));

import { useConflictLog } from '@/services/conflictLog';
import { flush } from '@/services/syncEngine';
import { __resetSyncLedger } from '@/services/syncLedger';
import { useSyncQueue } from '@/services/syncQueue';
import type { Habit, Routine, Task } from '@/types';

import { useHabitsStore } from './habitsStore';
import { useRoutinesStore } from './routinesStore';
import { useTasksStore } from './tasksStore';

const ID = '22222222-2222-4222-8222-222222222222';
const THEN = '2026-12-01T08:00:00.000Z';
const base = { id: ID, userId: mockUid, createdAt: THEN, updatedAt: THEN };

const task = {
  ...base,
  title: 'before',
  category: 'personal',
  priority: 'none',
  recurrence: 'none',
  completed: false,
  completedAt: null,
} as Task;
const habit = {
  ...base,
  name: 'before',
  icon: 'leaf',
  color: '#000',
  category: 'health',
  cadence: 'daily',
  targetPerPeriod: 1,
  completedDates: [],
  reminderEnabled: false,
  archived: false,
} as unknown as Habit;
const routine = {
  ...base,
  name: 'before',
  type: 'morning',
  days: [],
  steps: [],
  completedStepIds: [],
  skippedStepIds: [],
  active: true,
} as unknown as Routine;

/** Each slice, spoken to the same way. */
const slices = [
  {
    entity: 'tasks' as const,
    seed: () => useTasksStore.setState({ tasks: [task] }),
    records: () => useTasksStore.getState().tasks,
    edit: () => useTasksStore.getState().update(ID, { title: 'after' }),
    patch: { title: 'after' },
  },
  {
    entity: 'habits' as const,
    seed: () => useHabitsStore.setState({ habits: [habit] }),
    records: () => useHabitsStore.getState().habits,
    edit: () => useHabitsStore.getState().update(ID, { name: 'after' }),
    patch: { name: 'after' },
  },
  {
    entity: 'routines' as const,
    seed: () => useRoutinesStore.setState({ routines: [routine] }),
    records: () => useRoutinesStore.getState().routines,
    edit: () => useRoutinesStore.getState().update(ID, { name: 'after' }),
    patch: { name: 'after' },
  },
];

beforeEach(async () => {
  await AsyncStorage.clear();
  for (const table of Object.keys(mockDb)) delete mockDb[table];
  mockOffline = false;
  mockHoldInsert = null;
  mockHoldList = null;
  useConflictLog.setState({ conflicts: [], hydrated: true });
  __resetSyncLedger();
  useSyncQueue.setState({ ops: [], retired: [], sending: new Set(), hydrated: true });
  useTasksStore.setState({ tasks: [] });
  useHabitsStore.setState({ habits: [] });
  useRoutinesStore.setState({ routines: [] });
});

describe.each(slices)('$entity: an edit to a row the server does not have', (slice) => {
  const queueEdit = () =>
    useSyncQueue.getState().enqueue({
      entity: slice.entity,
      kind: 'update',
      recordId: ID,
      userId: mockUid,
      payload: { ...slice.patch, updatedAt: new Date().toISOString() },
    });

  it('deleted on another device: the edit goes, and so does the copy here', async () => {
    slice.seed();
    __resetSyncLedger({ [slice.entity]: { synced: [ID], deleted: [] } });

    await slice.edit();

    expect(slice.records()).toEqual([]);
    expect(mockDb[slice.entity] ?? []).toEqual([]);
    expect(useSyncQueue.getState().ops).toEqual([]);
  });

  it('never reached the server: the whole record is sent', async () => {
    slice.seed();

    await slice.edit();

    expect(mockDb[slice.entity]).toEqual([expect.objectContaining({ id: ID, ...slice.patch })]);
    expect(useSyncQueue.getState().ops).toEqual([]);
  });

  it('queued, then deleted elsewhere: the flush drops it instead of retrying', async () => {
    slice.seed();
    __resetSyncLedger({ [slice.entity]: { synced: [ID], deleted: [] } });
    queueEdit();

    await flush(mockUid);

    expect(mockDb[slice.entity] ?? []).toEqual([]);
    expect(useSyncQueue.getState().ops).toEqual([]);
    expect(useSyncQueue.getState().retired).toEqual([]);
  });

  it('queued, and never created: the flush sends the whole record', async () => {
    slice.seed();
    queueEdit();

    await flush(mockUid);

    expect(mockDb[slice.entity]).toEqual([expect.objectContaining({ id: ID })]);
    expect(useSyncQueue.getState().ops).toEqual([]);
  });
});

describe('an edit made while the create is on the wire', () => {
  it('shows at once, outlives the answer, and is sent after it', async () => {
    let land!: () => void;
    mockHoldInsert = new Promise((resolve) => (land = resolve));
    const adding = useTasksStore.getState().add(NEW_TASK);
    const title = () => useTasksStore.getState().tasks[0]!.title;
    const editing = useTasksStore
      .getState()
      .update(useTasksStore.getState().tasks[0]!.id, { title: 'second' });
    expect(title()).toBe('second');

    land();
    await adding;
    expect(title()).toBe('second');
    await editing;
    expect(title()).toBe('second');
    expect(mockDb.tasks).toMatchObject([{ title: 'second' }]);
  });
});

const NEW_TASK = {
  title: 'new',
  category: 'personal' as Task['category'],
  priority: 'none' as const,
  recurrence: 'none' as const,
};

describe('a record made here', () => {
  it('stays deleted when another device deletes it before the next load', async () => {
    const { id } = await useTasksStore.getState().add(NEW_TASK);
    expect(mockDb.tasks).toEqual([expect.objectContaining({ id })]);
    mockDb.tasks = [];

    await useTasksStore.getState().load();

    expect(useTasksStore.getState().tasks).toEqual([]);
    expect(useSyncQueue.getState().ops).toEqual([]);
  });

  it('is not taken for a deleted one by a list asked for before it was made', async () => {
    let answer!: () => void;
    mockHoldList = new Promise((resolve) => (answer = resolve));
    const loading = useTasksStore.getState().load();
    // Until the list has been asked for.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const { id } = await useTasksStore.getState().add(NEW_TASK);
    answer();
    await loading;

    expect(useTasksStore.getState().tasks.map((t) => t.id)).toEqual([id]);
  });
});

describe('several tasks at once', () => {
  const two = [task, { ...task, id: '33333333-3333-4333-8333-333333333333', someday: true }];

  it('keeps here exactly what it sends', async () => {
    useTasksStore.setState({ tasks: two });
    mockOffline = true;

    await useTasksStore.getState().rescheduleMany(
      two.map((t) => t.id),
      '2026-12-24',
    );

    const { ops } = useSyncQueue.getState();
    expect(ops).toHaveLength(2);
    for (const op of ops) {
      const here = useTasksStore.getState().tasks.find((t) => t.id === op.recordId);
      expect(here).toMatchObject({ ...op.payload, dueDate: '2026-12-24' });
      expect(here?.someday ?? false).toBe(false);
    }
  });

  it('shows every change before the first one is sent', () => {
    useTasksStore.setState({ tasks: two });
    void useTasksStore.getState().planFor(
      two.map((t) => t.id),
      '2026-12-24',
    );
    expect(useTasksStore.getState().tasks.map((t) => t.plannedOn)).toEqual([
      '2026-12-24',
      '2026-12-24',
    ]);
  });
});

describe('undoing a delete', () => {
  it('brings a habit back with its notes', async () => {
    const noted = { ...habit, notes: { '2026-12-20': 'slept badly' } };
    useHabitsStore.setState({ habits: [noted] });

    await useHabitsStore.getState().remove(ID);
    await useHabitsStore.getState().restore(noted);
    await useHabitsStore.getState().load();

    expect(useHabitsStore.getState().habits[0]!.notes).toEqual(noted.notes);
  });
});

describe('two writes to one record', () => {
  const dbTask = () => ({
    id: ID,
    user_id: mockUid,
    title: 'before',
    due_date: null,
    updated_at: THEN,
  });
  const update = (patch: Partial<Task>) => useTasksStore.getState().update(ID, patch);

  it('both land when the first was made offline and the second was not', async () => {
    mockDb.tasks = [dbTask()];
    useTasksStore.setState({ tasks: [task] });
    mockOffline = true;
    await update({ title: 'after' });
    mockOffline = false;
    await new Promise((resolve) => setTimeout(resolve, 5)); // a later moment
    await update({ dueDate: '2026-12-24' });
    await flush(mockUid);

    expect(mockDb.tasks).toMatchObject([{ title: 'after', due_date: '2026-12-24' }]);
    expect(useConflictLog.getState().conflicts).toEqual([]);
    expect(useSyncQueue.getState().ops).toEqual([]);
  });

  it('does not bring back a task made offline and deleted online', async () => {
    mockOffline = true;
    const { id } = await useTasksStore.getState().add(NEW_TASK);
    mockOffline = false;
    await useTasksStore.getState().remove(id);
    await flush(mockUid, true);

    expect(mockDb.tasks ?? []).toEqual([]);
    expect(useSyncQueue.getState().ops).toEqual([]);
  });
});
