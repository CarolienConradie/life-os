import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * The app can be closed at any moment, including while a save is on its way.
 * Whatever was on the wire has to be sent when it opens again, and sending it
 * must be harmless if it had arrived after all: from here the two look the same.
 *
 * Supabase is faked at the client. `mockTables` is the server; writing to it
 * directly is another device.
 */

const mockUid = '11111111-1111-4111-8111-111111111111';
type Row = Record<string, unknown>;
const mockTables: Record<string, Row[]> = {};
/** What becomes of a write: answered, lost on the way, or done and not answered. */
let mockNetwork: 'up' | 'never arrives' | 'never answers' = 'up';

jest.mock('@/services/supabase', () => {
  const from = (table: string) => {
    const rows = () => (mockTables[table] ??= []);
    const filters: ((r: Row) => boolean)[] = [];
    const found = () => rows().filter((r) => filters.every((f) => f(r)));
    let writes = false;
    let run = (): { data: Row[] | null; error: { message: string } | null } => ({
      data: found(),
      error: null,
    });
    const answer = async () => {
      if (writes && mockNetwork === 'never arrives') return new Promise<never>(() => {});
      const { data, error } = run();
      if (writes && mockNetwork === 'never answers') return new Promise<never>(() => {});
      return { data: data && data.map((r) => ({ ...r })), count: data?.length ?? 0, error };
    };
    const one = async () => {
      const { data, error } = await answer();
      return { data: data?.[0] ?? null, error };
    };
    const write = (does: typeof run) => {
      writes = true;
      run = does;
      return q;
    };
    const add = (row: Row) => {
      const made = { id: `server-${rows().length}`, ...row };
      rows().push(made);
      return { data: [made], error: null };
    };
    const q = {
      select: () => q,
      order: () => q,
      range: () => q,
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      match: (key: Row) => (filters.push((r) => Object.keys(key).every((c) => r[c] === key[c])), q),
      lt: (c: string, v: string) => (filters.push((r) => String(r[c]) < v), q),
      lte: (c: string, v: string) => (filters.push((r) => String(r[c]) <= v), q),
      insert: (row: Row) =>
        write(() =>
          rows().some((r) => r.id === row.id)
            ? { data: null, error: { message: 'duplicate key value violates unique constraint' } }
            : add(row),
        ),
      update: (patch: Row) =>
        write(() => ({
          data: found().map((r) => {
            // Migration 0072: only a later time is kept. Any other gets the clock.
            const later = String(patch.updated_at) > String(r.updated_at);
            return Object.assign(r, patch, !later && { updated_at: new Date().toISOString() });
          }),
          error: null,
        })),
      delete: () =>
        write(() => {
          const gone = found();
          mockTables[table] = rows().filter((r) => !gone.includes(r));
          return { data: gone, error: null };
        }),
      upsert: (row: Row, opts: { onConflict: string; ignoreDuplicates?: boolean }) =>
        write(() => {
          const cols = opts.onConflict.split(',');
          const there = rows().find((r) => cols.every((c) => r[c] === row[c]));
          if (!there) return add(row);
          return { data: opts.ignoreDuplicates ? [] : [Object.assign(there, row)], error: null };
        }),
      single: one,
      maybeSingle: one,
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => answer().then(ok, no),
    };
    return q;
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
import type { Task } from '@/types';

import { useReflectionStore } from './reflectionStore';
import { useRitualSkipStore } from './ritualSkipStore';
import { useTasksStore } from './tasksStore';

const ID = '22222222-2222-4222-8222-222222222222';
const DAY = '2026-12-20';
const THEN = '2026-12-01T08:00:00.000Z';
const taskRow = { id: ID, user_id: mockUid, title: 'before', updated_at: THEN };
const task = {
  id: ID,
  userId: mockUid,
  title: 'before',
  category: 'personal',
  priority: 'none',
  recurrence: 'none',
  completed: false,
  completedAt: null,
  createdAt: THEN,
  updatedAt: THEN,
} as Task;

const later = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

/** Everything in memory goes. What was stored stays. */
async function closeAndReopen() {
  await later();
  useSyncQueue.setState(useSyncQueue.getInitialState(), true);
  mockNetwork = 'up';
  await useSyncQueue.getState().hydrate();
}

const writes = [
  {
    what: 'a new task',
    table: 'tasks',
    before: [],
    write: () =>
      useTasksStore.getState().add({
        title: 'new',
        category: 'personal' as Task['category'],
        priority: 'none',
        recurrence: 'none',
      }),
    after: [{ title: 'new' }],
  },
  {
    what: 'an edited task',
    table: 'tasks',
    before: [taskRow],
    write: () => useTasksStore.getState().update(ID, { title: 'after' }),
    after: [{ id: ID, title: 'after' }],
  },
  {
    what: 'a deleted task',
    table: 'tasks',
    before: [taskRow],
    write: () => useTasksStore.getState().remove(ID),
    after: [],
  },
  {
    what: 'a reflection',
    table: 'reflections',
    before: [],
    write: () => useReflectionStore.getState().saveToday({ wentWell: 'a walk' }, DAY),
    after: [{ date: DAY, went_well: 'a walk' }],
  },
  {
    what: 'a skipped ritual',
    table: 'ritual_skips',
    before: [],
    write: async () => useRitualSkipStore.getState().skip('morning', DAY),
    after: [{ date: DAY, ritual: 'morning' }],
  },
];

beforeEach(async () => {
  await AsyncStorage.clear();
  for (const t of Object.keys(mockTables)) delete mockTables[t];
  mockNetwork = 'up';
  __resetSyncLedger({ tasks: { synced: [ID], deleted: [] } });
  useConflictLog.setState({ conflicts: [], hydrated: true });
  useSyncQueue.setState({ ...useSyncQueue.getInitialState(), hydrated: true }, true);
  useTasksStore.setState({ tasks: [task] });
  useReflectionStore.setState({ reflections: [], loaded: true });
  useRitualSkipStore.setState({ skips: {}, loaded: true });
});

describe.each(writes)('closed while saving $what', ({ table, before, write, after }) => {
  beforeEach(() => {
    mockTables[table] = before.map((r) => ({ ...r }));
  });

  it('sends it when the app opens again', async () => {
    mockNetwork = 'never arrives';
    void write();
    await closeAndReopen();
    await flush(mockUid);

    expect(mockTables[table]).toHaveLength(after.length);
    expect(mockTables[table]).toMatchObject(after);
    expect(useSyncQueue.getState().ops).toEqual([]);
  });

  it('changes nothing if it had arrived', async () => {
    mockNetwork = 'never answers';
    void write();
    await later();
    const arrived = mockTables[table]!.map((r) => ({ ...r }));
    expect(arrived).toHaveLength(after.length);
    await closeAndReopen();
    await flush(mockUid);

    expect(mockTables[table]).toEqual(arrived);
    expect(useConflictLog.getState().conflicts).toEqual([]);
    expect(useSyncQueue.getState().ops).toEqual([]);
  });
});

it('sends the edits that were waiting behind the one on the wire', async () => {
  mockTables.tasks = [{ ...taskRow }];
  mockNetwork = 'never arrives';
  void useTasksStore.getState().update(ID, { title: 'after' });
  await later();
  void useTasksStore.getState().update(ID, { dueDate: '2026-12-24' });
  await closeAndReopen();
  await flush(mockUid);
  await flush(mockUid);

  expect(mockTables.tasks).toMatchObject([{ title: 'after', due_date: '2026-12-24' }]);
  expect(useConflictLog.getState().conflicts).toEqual([]);
});

describe('a new task that arrived, though the app was closed before it knew', () => {
  const NEW = { category: 'personal' as Task['category'], priority: 'none', recurrence: 'none' };
  const addAndClose = async () => {
    mockNetwork = 'never answers';
    void useTasksStore.getState().add({ ...NEW, title: 'new' } as never);
    await closeAndReopen();
    // Still no connection, so the create is waiting when the next change is made.
    return useTasksStore.getState().tasks.find((t) => t.title === 'new')!.id;
  };

  it('is deleted there too when it is deleted here', async () => {
    const id = await addAndClose();
    await useTasksStore.getState().remove(id);
    await flush(mockUid);
    expect(mockTables.tasks).toEqual([]);
  });

  it('gets the edit made next', async () => {
    const id = await addAndClose();
    await useTasksStore.getState().update(id, { title: 'renamed' });
    await flush(mockUid);
    await flush(mockUid);
    expect(mockTables.tasks).toMatchObject([{ title: 'renamed' }]);
  });
});

it('sends every task of a bulk change, not just the one it was on', async () => {
  const other = '33333333-3333-4333-8333-333333333333';
  mockTables.tasks = [{ ...taskRow }, { ...taskRow, id: other }];
  useTasksStore.setState({ tasks: [task, { ...task, id: other }] });
  mockNetwork = 'never arrives';
  void useTasksStore.getState().rescheduleMany([ID, other], '2026-12-24');
  await closeAndReopen();
  await flush(mockUid);

  expect(mockTables.tasks.map((t) => t.due_date)).toEqual(['2026-12-24', '2026-12-24']);
});
