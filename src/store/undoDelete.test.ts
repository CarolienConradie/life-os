import type { Habit, Routine, Task } from '@/types';

/**
 * Undo after a delete that could not reach the server yet.
 *
 * The delete sits in the queue with a backoff. Undo used to re-create the row
 * directly and leave that delete queued, so a minute later the queue removed
 * the record the user had just brought back.
 */

jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: true, supabase: {} }));
jest.mock('@/services/sentry', () => ({ captureException: jest.fn() }));
jest.mock('./authStore', () => ({
  useAuthStore: {
    getState: () => ({ session: { user: { id: '11111111-1111-4111-8111-111111111111' } } }),
  },
}));

const mockService = () => ({
  list: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
});
const mockTasks = mockService();
const mockHabits = mockService();
const mockRoutines = mockService();
// Factories run when the stores are first imported — before the consts above
// exist — so every lookup has to happen at call time, not at factory time.
jest.mock('@/services/tasksService', () => ({
  tasksService: {
    list: (...a: unknown[]) => mockTasks.list(...a),
    create: (...a: unknown[]) => mockTasks.create(...a),
    update: (...a: unknown[]) => mockTasks.update(...a),
    remove: (...a: unknown[]) => mockTasks.remove(...a),
  },
}));
jest.mock('@/services/habitsService', () => ({
  habitsService: {
    list: (...a: unknown[]) => mockHabits.list(...a),
    create: (...a: unknown[]) => mockHabits.create(...a),
    update: (...a: unknown[]) => mockHabits.update(...a),
    remove: (...a: unknown[]) => mockHabits.remove(...a),
  },
}));
jest.mock('@/services/routinesService', () => ({
  routinesService: {
    list: (...a: unknown[]) => mockRoutines.list(...a),
    create: (...a: unknown[]) => mockRoutines.create(...a),
    update: (...a: unknown[]) => mockRoutines.update(...a),
    remove: (...a: unknown[]) => mockRoutines.remove(...a),
  },
}));

import { __resetSyncLedger } from '@/services/syncLedger';
import { useSyncQueue } from '@/services/syncQueue';

import { useHabitsStore } from './habitsStore';
import { useRoutinesStore } from './routinesStore';
import { useTasksStore } from './tasksStore';

const ID = '22222222-2222-4222-8222-222222222222';
const OFFLINE = () => Promise.reject(new TypeError('Network request failed'));

const cases = [
  {
    entity: 'tasks',
    service: mockTasks,
    seed: () => useTasksStore.setState({ tasks: [{ id: ID, title: 't' } as Task] }),
    remove: () => useTasksStore.getState().remove(ID),
    restore: () => useTasksStore.getState().restore({ id: ID, title: 't' } as Task),
  },
  {
    entity: 'habits',
    service: mockHabits,
    seed: () => useHabitsStore.setState({ habits: [{ id: ID, name: 'h' } as Habit] }),
    remove: () => useHabitsStore.getState().remove(ID),
    restore: () => useHabitsStore.getState().restore({ id: ID, name: 'h' } as Habit),
  },
  {
    entity: 'routines',
    service: mockRoutines,
    seed: () =>
      useRoutinesStore.setState({
        routines: [{ id: ID, name: 'r', steps: [] } as unknown as Routine],
      }),
    remove: () => useRoutinesStore.getState().remove(ID),
    restore: () =>
      useRoutinesStore.getState().restore({ id: ID, name: 'r', steps: [] } as unknown as Routine),
  },
] as const;

beforeEach(() => {
  __resetSyncLedger();
  useSyncQueue.setState({ ops: [], retired: [], sending: new Set(), hydrated: true });
  for (const m of [mockTasks, mockHabits, mockRoutines])
    for (const fn of Object.values(m)) fn.mockReset();
});

describe.each(cases)('$entity', ({ entity, service, seed, remove, restore }) => {
  it('undo cancels a delete still waiting in the queue', async () => {
    seed();
    service.remove.mockImplementation(OFFLINE);
    await remove();
    expect(service.remove).toHaveBeenCalledWith(ID); // the harness reaches the mock
    expect(useSyncQueue.getState().ops.map((o) => o.kind)).toEqual(['delete']);

    service.create.mockResolvedValue({ id: ID });
    await restore();

    expect(
      useSyncQueue.getState().ops.filter((o) => o.entity === entity && o.kind === 'delete'),
    ).toEqual([]);
  });

  it('undo while the delete is on the wire sends the restore after it', async () => {
    const order: string[] = [];
    let answer!: () => void;
    service.remove.mockImplementation(
      () => new Promise<void>((resolve) => (answer = () => (order.push('delete'), resolve()))),
    );
    service.create.mockImplementation(async (record: unknown) => (order.push('create'), record));
    seed();
    const removing = remove();
    await restore();
    expect(service.create).not.toHaveBeenCalled();

    answer();
    await removing;
    expect(order).toEqual(['delete', 'create']);
    expect(useSyncQueue.getState().ops).toEqual([]);
  });
});
