import type { Task } from '@/types';

/**
 * A task edit that hits no row on the server has two opposite explanations:
 *   - its create never landed → push the whole local task (the self-heal)
 *   - another device deleted it → the edit is moot; don't bring it back
 * The ledger's `synced` set is what tells them apart.
 */

jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: true, supabase: {} }));
jest.mock('@/services/sentry', () => ({ captureException: jest.fn() }));
jest.mock('@/services/realtimeSync', () => ({ startRealtime: jest.fn(), stopRealtime: jest.fn() }));
jest.mock('@/store/authStore', () => ({
  useAuthStore: {
    getState: () => ({ session: { user: { id: '11111111-1111-4111-8111-111111111111' } } }),
  },
}));

const mockTasks = { list: jest.fn(), create: jest.fn(), update: jest.fn(), remove: jest.fn() };
jest.mock('@/services/tasksService', () => ({
  tasksService: {
    list: (...a: unknown[]) => mockTasks.list(...a),
    create: (...a: unknown[]) => mockTasks.create(...a),
    update: (...a: unknown[]) => mockTasks.update(...a),
    remove: (...a: unknown[]) => mockTasks.remove(...a),
  },
}));

import { flush } from '@/services/syncEngine';
import { __resetSyncLedger } from '@/services/syncLedger';
import { useSyncQueue } from '@/services/syncQueue';
import { useTasksStore } from '@/store/tasksStore';

const UID = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';
const task = { id: ID, userId: UID, title: 'edited offline' } as Task;
const NO_ROW = () =>
  Promise.reject(new Error('PGRST116 Cannot coerce the result to a single JSON object'));

beforeEach(() => {
  for (const fn of Object.values(mockTasks)) fn.mockReset();
  useSyncQueue.setState({ ops: [], retired: [], inFlightOpId: null, hydrated: true });
  useTasksStore.setState({ tasks: [task] });
  mockTasks.update.mockImplementation(NO_ROW);
  mockTasks.create.mockResolvedValue(task);
});

describe('replaying a queued edit', () => {
  const queueEdit = () =>
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'update',
      recordId: ID,
      userId: UID,
      payload: { title: 'edited offline' },
    });

  it('does not re-create a task another device deleted', async () => {
    __resetSyncLedger({ tasks: { synced: [ID], deleted: [] } });
    queueEdit();

    await flush(UID);

    expect(mockTasks.create).not.toHaveBeenCalled();
    expect(useSyncQueue.getState().ops).toEqual([]);
  });

  it('still pushes a task whose create never reached the server', async () => {
    __resetSyncLedger({ tasks: { synced: [], deleted: [] } });
    queueEdit();

    await flush(UID);

    expect(mockTasks.create).toHaveBeenCalledWith(task);
  });
});

describe('editing directly', () => {
  it('does not re-create a task another device deleted, and drops it here', async () => {
    __resetSyncLedger({ tasks: { synced: [ID], deleted: [] } });

    await useTasksStore.getState().update(ID, { title: 'edited' });

    expect(mockTasks.create).not.toHaveBeenCalled();
    expect(useSyncQueue.getState().ops).toEqual([]);
    expect(useTasksStore.getState().tasks).toEqual([]);
  });

  it('still pushes a task whose create never reached the server', async () => {
    __resetSyncLedger({ tasks: { synced: [], deleted: [] } });

    await useTasksStore.getState().update(ID, { title: 'edited' });

    expect(mockTasks.create).toHaveBeenCalled();
  });
});
