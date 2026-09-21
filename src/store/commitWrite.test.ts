const mockEnqueue = jest.fn();
let mockUserId: string | null = 'user-1';
let mockConfigured = true;

jest.mock('@/services/syncQueue', () => ({
  useSyncQueue: { getState: () => ({ enqueue: (...args: unknown[]) => mockEnqueue(...args) }) },
}));
jest.mock('@/services/supabase', () => ({
  get isSupabaseConfigured() {
    return mockConfigured;
  },
}));
jest.mock('./currentUser', () => ({ currentUserId: () => mockUserId }));

import { commitWrite } from './commitWrite';

beforeEach(() => {
  mockEnqueue.mockClear();
  mockUserId = 'user-1';
  mockConfigured = true;
});

const write = (send: () => Promise<unknown>, onSent?: (r: unknown) => void) =>
  commitWrite({
    entity: 'tasks',
    kind: 'update',
    recordId: 't1',
    payload: { title: 'x' },
    send,
    onSent,
  });

describe('commitWrite', () => {
  it('queues nothing when the write lands', async () => {
    const onSent = jest.fn();
    await write(() => Promise.resolve({ id: 't1' }), onSent);

    expect(mockEnqueue).not.toHaveBeenCalled();
    expect(onSent).toHaveBeenCalledWith({ id: 't1' });
  });

  it('queues the write when it fails, with the error on the op', async () => {
    await write(() => Promise.reject(new Error('network request failed')));

    expect(mockEnqueue).toHaveBeenCalledWith({
      entity: 'tasks',
      kind: 'update',
      recordId: 't1',
      userId: 'user-1',
      payload: { title: 'x' },
      lastError: 'network request failed',
    });
  });

  it('does not run onSent when the write failed', async () => {
    const onSent = jest.fn();
    await write(() => Promise.reject(new Error('boom')), onSent);
    expect(onSent).not.toHaveBeenCalled();
  });

  it('never rejects — a failed write is queued, not thrown at the caller', async () => {
    await expect(write(() => Promise.reject(new Error('boom')))).resolves.toBeUndefined();
  });

  it('sends nothing at all with no backend configured', async () => {
    // Demo mode. Queueing here would fill the outbox with writes for a server
    // that was never set up, and the chip would show a count that can never
    // clear.
    mockConfigured = false;
    const send = jest.fn();
    await write(send as () => Promise<unknown>);

    expect(send).not.toHaveBeenCalled();
    expect(mockEnqueue).not.toHaveBeenCalled();
  });

  it('sends nothing while signed out', async () => {
    mockUserId = null;
    const send = jest.fn();
    await write(send as () => Promise<unknown>);

    expect(send).not.toHaveBeenCalled();
    expect(mockEnqueue).not.toHaveBeenCalled();
  });

  it('defaults the payload to empty, which is what a delete replays with', async () => {
    await commitWrite({
      entity: 'tasks',
      kind: 'delete',
      recordId: 't1',
      send: () => Promise.reject(new Error('offline')),
    });

    expect(mockEnqueue).toHaveBeenCalledWith(expect.objectContaining({ payload: {} }));
  });
});
