import AsyncStorage from '@react-native-async-storage/async-storage';

import { __resetSyncLedger, noteSynced } from '@/services/syncLedger';
import { useSyncQueue } from '@/services/syncQueue';
import type { Task } from '@/types';

jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {},
}));

const mockList = jest.fn<Promise<Task[]>, [string]>();
jest.mock('@/services/tasksService', () => ({
  tasksService: {
    list: (uid: string) => mockList(uid),
    remove: jest.fn(() => Promise.resolve()),
  },
}));

const mockUid = '11111111-1111-4111-8111-111111111111';
jest.mock('./authStore', () => ({
  useAuthStore: { getState: () => ({ session: { user: { id: mockUid } }, profile: null }) },
}));

// Imported after the mocks on purpose: the store reads its collaborators at
// module load, so hoisting this above `jest.mock` would bind the real ones.
import { useTasksStore } from './tasksStore';

const ID_A = '22222222-2222-4222-8222-222222222222';
const ID_B = '33333333-3333-4333-8333-333333333333';

function mk(id: string, title = 'A task'): Task {
  const now = new Date().toISOString();
  return {
    id,
    userId: mockUid,
    title,
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  } as Task;
}

beforeEach(async () => {
  // `load()` paints from the cache first, and the AsyncStorage mock persists
  // across tests in a file — without this, one test's tasks leak into the next.
  await AsyncStorage.clear();
  __resetSyncLedger();
  mockList.mockReset();
  useSyncQueue.setState({ ops: [], hydrated: true });
  useTasksStore.setState({ tasks: [], loaded: false });
});

/**
 * The reported bug: a task deleted on the phone reappeared on the desktop, and
 * the desktop then re-uploaded it — so the delete never stuck anywhere.
 */
describe('tasksStore.load and deletions', () => {
  it('drops a task deleted on another device', async () => {
    useTasksStore.setState({ tasks: [mk(ID_A), mk(ID_B)] });
    noteSynced('tasks', [ID_A, ID_B]);
    mockList.mockResolvedValue([mk(ID_B)]);

    await useTasksStore.getState().load();

    expect(useTasksStore.getState().tasks.map((t) => t.id)).toEqual([ID_B]);
  });

  it('does not re-upload a task deleted on another device', async () => {
    useTasksStore.setState({ tasks: [mk(ID_A)] });
    noteSynced('tasks', [ID_A]);
    mockList.mockResolvedValue([]);

    await useTasksStore.getState().load();

    const creates = useSyncQueue.getState().ops.filter((o) => o.kind === 'create');
    expect(creates).toHaveLength(0);
  });

  it('still re-uploads a task the server has genuinely never seen', async () => {
    useTasksStore.setState({ tasks: [mk(ID_A)] });
    // No `noteSynced` — the server has never confirmed this one.
    mockList.mockResolvedValue([]);

    await useTasksStore.getState().load();

    expect(useTasksStore.getState().tasks.map((t) => t.id)).toEqual([ID_A]);
    const creates = useSyncQueue.getState().ops.filter((o) => o.kind === 'create');
    expect(creates.map((o) => o.recordId)).toEqual([ID_A]);
  });

  it('does not resurrect a task whose local delete has not reached the server', async () => {
    useTasksStore.setState({ tasks: [mk(ID_A), mk(ID_B)] });
    noteSynced('tasks', [ID_A, ID_B]);

    await useTasksStore.getState().remove(ID_A);
    // The server still returns the row — the delete is queued, not applied.
    mockList.mockResolvedValue([mk(ID_A), mk(ID_B)]);
    await useTasksStore.getState().load();

    expect(useTasksStore.getState().tasks.map((t) => t.id)).toEqual([ID_B]);
  });

  it('restore brings a task back and keeps it through the next load', async () => {
    const task = mk(ID_A);
    useTasksStore.setState({ tasks: [task] });
    noteSynced('tasks', [ID_A]);

    await useTasksStore.getState().remove(ID_A);
    await useTasksStore.getState().restore(task);

    mockList.mockResolvedValue([mk(ID_A)]);
    await useTasksStore.getState().load();

    expect(useTasksStore.getState().tasks.map((t) => t.id)).toEqual([ID_A]);
  });
});
