jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {},
}));

import { useSyncQueue } from '@/services/syncQueue';
import { tasksService } from '@/services/tasksService';
import type { Task } from '@/types';

import { useAuthStore } from './authStore';
import { useTasksStore } from './tasksStore';

function mk(patch: Partial<Task> = {}): Task {
  const now = new Date().toISOString();
  return {
    id: '11111111-1111-4111-8111-111111111111',
    userId: 'user-1',
    title: 'stranded',
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    ...patch,
  } as Task;
}

describe('load reconciliation', () => {
  afterEach(() => jest.restoreAllMocks());

  it('re-queues local tasks the server does not have', async () => {
    // A sync op that fails 8 times is retired and dropped, which used to leave
    // a local-only task with nothing to push it — stranded on one device
    // permanently. Load must notice and re-enqueue it.
    const enqueue = jest.fn();
    jest
      .spyOn(useSyncQueue, 'getState')
      .mockReturnValue({ ...useSyncQueue.getState(), enqueue } as ReturnType<
        typeof useSyncQueue.getState
      >);
    jest.spyOn(useAuthStore, 'getState').mockReturnValue({
      ...useAuthStore.getState(),
      profile: { id: 'user-1' },
    } as ReturnType<typeof useAuthStore.getState>);
    jest.spyOn(tasksService, 'list').mockResolvedValue([]);

    const orphan = mk();
    useTasksStore.setState({ tasks: [orphan], loaded: true });
    await useTasksStore.getState().load();

    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'tasks', kind: 'create', recordId: orphan.id }),
    );
  });

  it('does not re-queue a task the server already has', async () => {
    const enqueue = jest.fn();
    jest
      .spyOn(useSyncQueue, 'getState')
      .mockReturnValue({ ...useSyncQueue.getState(), enqueue } as ReturnType<
        typeof useSyncQueue.getState
      >);
    jest.spyOn(useAuthStore, 'getState').mockReturnValue({
      ...useAuthStore.getState(),
      profile: { id: 'user-1' },
    } as ReturnType<typeof useAuthStore.getState>);

    const synced = mk();
    jest.spyOn(tasksService, 'list').mockResolvedValue([synced]);
    useTasksStore.setState({ tasks: [synced], loaded: true });
    await useTasksStore.getState().load();

    expect(enqueue).not.toHaveBeenCalled();
  });
});
