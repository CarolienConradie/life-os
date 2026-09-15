import type { Task } from '@/types';

/**
 * A DELETE event means the row is already gone from the server. Applying it is
 * a local removal — calling the store's user-facing `remove` sent a second
 * delete for every one, and queued one more when offline.
 */

const mockHandlers: Record<string, (payload: unknown) => void> = {};
jest.mock('@/services/supabase', () => {
  const channel = {
    on: (_type: string, filter: { table: string }, cb: (payload: unknown) => void) => {
      mockHandlers[filter.table] = cb;
      return channel;
    },
    subscribe: () => channel,
  };
  return {
    isSupabaseConfigured: true,
    supabase: { channel: () => channel, removeChannel: () => Promise.resolve() },
  };
});
jest.mock('@/services/sentry', () => ({ captureException: jest.fn() }));
jest.mock('@/store/authStore', () => ({
  useAuthStore: {
    getState: () => ({ session: { user: { id: '11111111-1111-4111-8111-111111111111' } } }),
  },
}));

const mockTasksRemove = jest.fn();
const mockMoodRemove = jest.fn();
jest.mock('@/services/tasksService', () => ({
  tasksService: { list: jest.fn(), remove: (...a: unknown[]) => mockTasksRemove(...a) },
}));
jest.mock('@/services/moodService', () => ({
  moodService: { list: jest.fn(), remove: (...a: unknown[]) => mockMoodRemove(...a) },
}));

import { startRealtime, stopRealtime } from '@/services/realtimeSync';
import { __resetSyncLedger, reconcileDeletions } from '@/services/syncLedger';
import { useSyncQueue } from '@/services/syncQueue';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useTasksStore } from '@/store/tasksStore';

const UID = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
  mockTasksRemove.mockReset();
  mockMoodRemove.mockReset();
  useSyncQueue.setState({ ops: [], retired: [], hydrated: true });
  startRealtime(UID);
});
afterEach(() => stopRealtime());

it('removes a task deleted elsewhere without sending another delete', () => {
  __resetSyncLedger({ tasks: { synced: [ID], deleted: [] } });
  useTasksStore.setState({ tasks: [{ id: ID, title: 't' } as Task] });

  mockHandlers.tasks!({ eventType: 'DELETE', old: { id: ID } });

  expect(useTasksStore.getState().tasks).toEqual([]);
  expect(mockTasksRemove).not.toHaveBeenCalled();
  expect(useSyncQueue.getState().ops).toEqual([]);
  // Nothing left in the ledger that could mistake the id for a pending create.
  expect(reconcileDeletions('tasks', [], []).ghosts).toEqual([]);
});

it('removes a mood check-in deleted elsewhere without sending another delete', () => {
  useMoodCheckInStore.setState({ checkIns: [{ id: ID } as never] });

  mockHandlers.mood_check_ins!({ eventType: 'DELETE', old: { id: ID } });

  expect(useMoodCheckInStore.getState().checkIns).toEqual([]);
  expect(mockMoodRemove).not.toHaveBeenCalled();
});
