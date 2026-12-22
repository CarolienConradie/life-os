import AsyncStorage from '@react-native-async-storage/async-storage';

let mockUserId: string | null = 'user-1';
let mockConfigured = true;
const mockSend = jest.fn();

jest.mock('@/services/syncEngine', () => ({
  syncEngine: { send: (...args: unknown[]) => mockSend(...args) },
}));
jest.mock('@/services/supabase', () => ({
  get isSupabaseConfigured() {
    return mockConfigured;
  },
}));
jest.mock('./currentUser', () => ({ currentUserId: () => mockUserId }));

import { useSyncQueue } from '@/services/syncQueue';

import { commitWrite } from './commitWrite';

const T1 = '7c1f9a20-3b4d-4e51-9a62-8d0f5c2b1e33';
const T2 = '2a4b6c8d-1e3f-4a5b-8c7d-9e0f1a2b3c4d';
const edit = (recordId: string, title = 'x') => ({
  entity: 'tasks' as const,
  kind: 'update' as const,
  recordId,
  payload: { title },
});
const queued = () => useSyncQueue.getState().ops;

beforeEach(async () => {
  await AsyncStorage.clear();
  useSyncQueue.setState({ ...useSyncQueue.getInitialState(), hydrated: true }, true);
  mockSend.mockReset().mockResolvedValue(undefined);
  mockUserId = 'user-1';
  mockConfigured = true;
});

describe('commitWrite', () => {
  it('stores the write before it is sent', async () => {
    let stored: string | null = null;
    mockSend.mockImplementation(async () => {
      stored = await AsyncStorage.getItem('@lifeos/sync-queue-v1');
    });
    await commitWrite(edit(T1));

    expect(mockSend).toHaveBeenCalledWith({ userId: 'user-1', entity: 'tasks', recordId: T1 });
    expect(JSON.parse(stored!)).toMatchObject([
      { entity: 'tasks', kind: 'update', recordId: T1, userId: 'user-1', payload: { title: 'x' } },
    ]);
  });

  it('has all of several writes in the outbox before the first is sent', async () => {
    const seen: number[] = [];
    mockSend.mockImplementation(async () => void seen.push(queued().length));
    await commitWrite(edit(T1), edit(T2));

    expect(seen).toEqual([2, 2]);
  });

  it('waits for last session’s writes, which go first', async () => {
    useSyncQueue.getState().enqueue({ ...edit(T1, 'last session'), userId: 'user-1' });
    await Promise.resolve();
    useSyncQueue.setState(useSyncQueue.getInitialState(), true);
    let titles: unknown[] = [];
    mockSend.mockImplementation(async () => void (titles = queued().map((o) => o.payload.title)));
    await commitWrite(edit(T1, 'now'));

    expect(titles).toEqual(['last session', 'now']);
  });

  it('defaults the payload to empty, which is what a delete is sent with', async () => {
    await commitWrite({ entity: 'tasks', kind: 'delete', recordId: T1 });
    expect(queued()).toMatchObject([{ kind: 'delete', payload: {} }]);
  });

  it('does nothing at all with no backend configured', async () => {
    // Demo mode. Queueing here would fill the outbox with writes for a server
    // that was never set up, and the chip would show a count that can never
    // clear.
    mockConfigured = false;
    await commitWrite(edit(T1));
    expect(queued()).toEqual([]);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('does nothing while signed out', async () => {
    mockUserId = null;
    await commitWrite(edit(T1));
    expect(queued()).toEqual([]);
    expect(mockSend).not.toHaveBeenCalled();
  });
});
