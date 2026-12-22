import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  enqueueMissingCreates,
  isValidUUID,
  readyOps,
  selectPendingCount,
  unsyncedCount,
  useSyncQueue,
} from './syncQueue';

const UID = 'user_1';
// Real uuids: `enqueueMissingCreates` refuses anything Postgres would reject.
const H1 = '7c1f9a20-3b4d-4e51-9a62-8d0f5c2b1e33';
const H2 = '2a4b6c8d-1e3f-4a5b-8c7d-9e0f1a2b3c4d';

function base() {
  return {
    entity: 'tasks' as const,
    userId: UID,
    payload: {} as Record<string, unknown>,
  };
}

// Reset the store between tests so each starts from a clean state.
beforeEach(() => {
  useSyncQueue.setState({ ops: [], retired: [], sending: new Set(), hydrated: true });
});

describe('syncQueue.hydrate', () => {
  const persisted = {
    id: 'op_yesterday',
    entity: 'tasks',
    kind: 'update',
    recordId: H1,
    userId: UID,
    payload: { title: 'from yesterday' },
    attempts: 0,
    createdAt: '2026-09-14T20:00:00.000Z',
    nextAttemptAt: 0,
  };

  beforeEach(async () => {
    await AsyncStorage.clear();
    await AsyncStorage.setItem('@lifeos/sync-queue-v1', JSON.stringify([persisted]));
    useSyncQueue.setState({ ops: [], retired: [], hydrated: false });
  });

  it('keeps last session’s ops when a write is queued before the queue has loaded', async () => {
    useSyncQueue.getState().enqueue({ ...base(), kind: 'update', recordId: H2 });
    await useSyncQueue.getState().hydrate();

    expect(useSyncQueue.getState().ops.map((o) => o.recordId)).toEqual([H1, H2]);
    const stored = JSON.parse((await AsyncStorage.getItem('@lifeos/sync-queue-v1')) ?? '[]');
    expect(stored.map((o: { recordId: string }) => o.recordId)).toEqual([H1, H2]);
  });

  it('keeps a queued ritual skip, whose id is its date and ritual, across a relaunch', async () => {
    const skip = {
      ...persisted,
      id: 'op_skip',
      entity: 'ritualSkip',
      kind: 'upsert',
      recordId: '2026-09-15#evening',
      payload: { userId: UID, date: '2026-09-15', ritual: 'evening' },
    };
    await AsyncStorage.setItem('@lifeos/sync-queue-v1', JSON.stringify([persisted, skip]));

    await useSyncQueue.getState().hydrate();

    expect(useSyncQueue.getState().ops.map((o) => o.id)).toEqual(['op_yesterday', 'op_skip']);
  });

  it.each([
    ['morning', '2026-09-15'],
    ['reflection', '2026-09-15'],
    ['dailyState', '2026-09-15#evening'],
    ['reflection', H1], // queued before these were keyed by day
  ] as const)('keeps a queued %s saved as %s across a relaunch', async (entity, recordId) => {
    useSyncQueue.getState().enqueue({ entity, kind: 'upsert', recordId, userId: UID, payload: {} });
    await new Promise((resolve) => setTimeout(resolve, 0));
    useSyncQueue.setState({ ops: [], hydrated: false });
    await useSyncQueue.getState().hydrate();

    expect(useSyncQueue.getState().ops.map((o) => o.recordId)).toContain(recordId);
  });

  it('still drops a pre-UUID-migration id on load', async () => {
    const legacy = { ...persisted, id: 'op_legacy', recordId: 'task_abc123' };
    await AsyncStorage.setItem('@lifeos/sync-queue-v1', JSON.stringify([persisted, legacy]));

    await useSyncQueue.getState().hydrate();

    expect(useSyncQueue.getState().ops.map((o) => o.id)).toEqual(['op_yesterday']);
  });

  it('loads the stored queue on its own when a write arrives first', async () => {
    useSyncQueue.getState().enqueue({ ...base(), kind: 'update', recordId: H2 });
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));

    expect(useSyncQueue.getState().hydrated).toBe(true);
    expect(useSyncQueue.getState().ops.map((o) => o.recordId)).toEqual([H1, H2]);
  });

  // Storage is only as good as the last write to it: a build killed mid-write, a
  // downgrade, an older schema. One bad entry used to cost every unsent change
  // on the device — the parse threw and the catch quietly marked the queue
  // loaded and empty.
  it('keeps the good ops when one stored entry is malformed', async () => {
    const malformed = { id: 'op_bad', entity: 'tasks', kind: 'update' }; // truncated
    await AsyncStorage.setItem('@lifeos/sync-queue-v1', JSON.stringify([persisted, malformed]));

    await useSyncQueue.getState().hydrate();

    expect(useSyncQueue.getState().ops.map((o) => o.id)).toEqual(['op_yesterday']);
  });

  it('drops an op whose kind is not one the engine can dispatch', async () => {
    const alien = { ...persisted, id: 'op_alien', kind: 'merge' };
    await AsyncStorage.setItem('@lifeos/sync-queue-v1', JSON.stringify([persisted, alien]));

    await useSyncQueue.getState().hydrate();

    expect(useSyncQueue.getState().ops.map((o) => o.id)).toEqual(['op_yesterday']);
  });

  it('survives storage holding something that is not a queue at all', async () => {
    await AsyncStorage.setItem('@lifeos/sync-queue-v1', '{"not":"an array"}');
    useSyncQueue.getState().enqueue({ ...base(), kind: 'update', recordId: H2 });

    await useSyncQueue.getState().hydrate();

    expect(useSyncQueue.getState().hydrated).toBe(true);
    expect(useSyncQueue.getState().ops.map((o) => o.recordId)).toEqual([H2]);
  });

  it('survives storage holding text that is not JSON', async () => {
    await AsyncStorage.setItem('@lifeos/sync-queue-v1', 'not json at all{');
    useSyncQueue.getState().enqueue({ ...base(), kind: 'update', recordId: H2 });

    await useSyncQueue.getState().hydrate();

    expect(useSyncQueue.getState().ops.map((o) => o.recordId)).toEqual([H2]);
  });
});

describe('syncQueue.enqueue', () => {
  it('appends a new op with attempts=0 and nextAttemptAt in the past', () => {
    useSyncQueue.getState().enqueue({ ...base(), kind: 'create', recordId: 't1' });
    const ops = useSyncQueue.getState().ops;
    expect(ops).toHaveLength(1);
    expect(ops[0]!.attempts).toBe(0);
    expect(ops[0]!.nextAttemptAt).toBeLessThanOrEqual(Date.now());
    expect(ops[0]!.entity).toBe('tasks');
    expect(ops[0]!.kind).toBe('create');
  });

  it('coalesces consecutive updates on the same record', () => {
    useSyncQueue.getState().enqueue({
      ...base(),
      kind: 'update',
      recordId: 't1',
      payload: { title: 'first' },
    });
    useSyncQueue.getState().enqueue({
      ...base(),
      kind: 'update',
      recordId: 't1',
      payload: { title: 'second', completed: true },
    });
    const ops = useSyncQueue.getState().ops;
    expect(ops).toHaveLength(1);
    expect(ops[0]!.payload).toEqual({ title: 'second', completed: true });
  });

  it('keeps an update apart from a queued create, which may have arrived already', () => {
    const queue = useSyncQueue.getState();
    queue.enqueue({ ...base(), kind: 'create', recordId: 't1', payload: { title: 'a' } });
    queue.enqueue({ ...base(), kind: 'update', recordId: 't1', payload: { title: 'b' } });
    expect(useSyncQueue.getState().ops.map((o) => [o.kind, o.payload.title])).toEqual([
      ['create', 'a'],
      ['update', 'b'],
    ]);
  });

  it('leaves only the delete of a record whose create is still queued', () => {
    // The delete too: the create may have arrived without our hearing of it.
    const queue = useSyncQueue.getState();
    queue.enqueue({ ...base(), kind: 'create', recordId: 't1' });
    queue.enqueue({ ...base(), kind: 'update', recordId: 't1', payload: { title: 'b' } });
    queue.enqueue({ ...base(), kind: 'delete', recordId: 't1' });
    expect(useSyncQueue.getState().ops.map((o) => o.kind)).toEqual(['delete']);
  });

  it('never merges into another account’s op for the same day', () => {
    const entry = { ...base(), entity: 'reflection' as const, recordId: '2026-09-15' };
    const save = (userId: string, wentWell: string) =>
      useSyncQueue.getState().enqueue({ ...entry, kind: 'upsert', userId, payload: { wentWell } });
    save('someone else', 'theirs');
    save(UID, 'mine');
    expect(useSyncQueue.getState().ops.map((o) => [o.userId, o.payload.wentWell])).toEqual([
      ['someone else', 'theirs'],
      [UID, 'mine'],
    ]);
  });

  it('keeps a delete when there is no queued create', () => {
    useSyncQueue.getState().enqueue({ ...base(), kind: 'delete', recordId: 't1' });
    const ops = useSyncQueue.getState().ops;
    expect(ops).toHaveLength(1);
    expect(ops[0]!.kind).toBe('delete');
  });

  it('does not merge updates across different records', () => {
    useSyncQueue.getState().enqueue({
      ...base(),
      kind: 'update',
      recordId: 't1',
      payload: { title: 'a' },
    });
    useSyncQueue.getState().enqueue({
      ...base(),
      kind: 'update',
      recordId: 't2',
      payload: { title: 'b' },
    });
    expect(useSyncQueue.getState().ops).toHaveLength(2);
  });
});

describe('syncQueue.claim', () => {
  const edit = (recordId: string, title: string) =>
    useSyncQueue.getState().enqueue({ ...base(), kind: 'update', recordId, payload: { title } });
  const claim = (recordId: string) =>
    useSyncQueue.getState().claim({ userId: UID, entity: 'tasks', recordId });

  it('hands out one op of a record at a time, oldest first', () => {
    edit(H1, 'first');
    const first = claim(H1)!;
    edit(H1, 'second');
    expect(first.payload.title).toBe('first');
    expect(claim(H1)).toBeNull();

    useSyncQueue.getState().ack(first.id);
    expect(claim(H1)!.payload.title).toBe('second');
  });

  it('offers the same one again after a failure, with what has joined it since', () => {
    edit(H1, 'first');
    useSyncQueue.getState().fail(claim(H1)!.id, 'Failed to fetch', Date.now() + 60_000, false);
    edit(H1, 'second');
    expect(claim(H1)).toMatchObject({ attempts: 1, payload: { title: 'second' } });
  });

  it('keeps records out of each other’s way', () => {
    edit(H1, 'a');
    edit(H2, 'b');
    expect(claim(H1)!.recordId).toBe(H1);
    expect(claim(H2)!.recordId).toBe(H2);
    expect(claim('nothing waiting')).toBeNull();
  });
});

describe('queued saves of a whole entry', () => {
  const save = (wentWell: string) =>
    useSyncQueue.getState().enqueue({
      entity: 'reflection',
      kind: 'upsert',
      recordId: '2026-09-15',
      userId: UID,
      payload: { wentWell },
    });
  const texts = () => useSyncQueue.getState().ops.map((o) => o.payload.wentWell);

  it('replaces the one still waiting', () => {
    save('a walk');
    save('a walk, and lunch');
    expect(texts()).toEqual(['a walk, and lunch']);
  });

  it('follows the one on the wire', () => {
    save('a walk');
    useSyncQueue.getState().claim(useSyncQueue.getState().ops[0]!);
    save('a walk, and lunch');
    expect(texts()).toEqual(['a walk', 'a walk, and lunch']);
  });
});

describe('syncQueue.ack / fail', () => {
  it('ack removes the op', () => {
    useSyncQueue.getState().enqueue({ ...base(), kind: 'create', recordId: 't1' });
    const opId = useSyncQueue.getState().ops[0]!.id;
    useSyncQueue.getState().ack(opId);
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('fail increments attempts and applies backoff', () => {
    useSyncQueue.getState().enqueue({ ...base(), kind: 'create', recordId: 't1' });
    const opId = useSyncQueue.getState().ops[0]!.id;
    const later = Date.now() + 5000;
    useSyncQueue.getState().fail(opId, 'boom', later);
    const op = useSyncQueue.getState().ops[0]!;
    expect(op.attempts).toBe(1);
    expect(op.nextAttemptAt).toBe(later);
    expect(op.lastError).toBe('boom');
  });
});

describe('syncQueue.retire / requeueRetired', () => {
  it('sets a retired op aside with its error instead of deleting it', () => {
    useSyncQueue.getState().enqueue({ ...base(), kind: 'update', recordId: 't1' });
    const opId = useSyncQueue.getState().ops[0]!.id;
    useSyncQueue.getState().retire(opId, 'violates check constraint');
    const { ops, retired } = useSyncQueue.getState();
    expect(ops).toHaveLength(0);
    expect(retired).toHaveLength(1);
    expect(retired[0]).toMatchObject({ recordId: 't1', lastError: 'violates check constraint' });
  });

  it('puts set-aside ops back in the queue with a fresh failure count', () => {
    useSyncQueue.getState().enqueue({ ...base(), kind: 'update', recordId: 't1' });
    const opId = useSyncQueue.getState().ops[0]!.id;
    useSyncQueue.getState().fail(opId, 'boom', Date.now() + 60_000);
    useSyncQueue.getState().retire(opId, 'boom');
    useSyncQueue.getState().requeueRetired(UID);
    const { ops, retired } = useSyncQueue.getState();
    expect(retired).toHaveLength(0);
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ recordId: 't1', attempts: 0, failures: 0 });
    expect(ops[0]!.nextAttemptAt).toBeLessThanOrEqual(Date.now());
  });

  it('only requeues the given user and clears set-aside ops on sign-out', () => {
    useSyncQueue.getState().enqueue({ ...base(), kind: 'update', recordId: 't1' });
    useSyncQueue.getState().enqueue({ ...base(), userId: 'other', kind: 'update', recordId: 't2' });
    for (const op of [...useSyncQueue.getState().ops]) useSyncQueue.getState().retire(op.id, 'x');
    useSyncQueue.getState().requeueRetired(UID);
    expect(useSyncQueue.getState().retired.map((o) => o.userId)).toEqual(['other']);
    useSyncQueue.getState().clearForUser('other');
    expect(useSyncQueue.getState().retired).toHaveLength(0);
  });
});

describe('syncQueue.clearForUser', () => {
  it("removes only the target user's ops", () => {
    useSyncQueue.getState().enqueue({ ...base(), userId: 'u1', kind: 'create', recordId: 't1' });
    useSyncQueue.getState().enqueue({ ...base(), userId: 'u2', kind: 'create', recordId: 't2' });
    useSyncQueue.getState().clearForUser('u1');
    const ops = useSyncQueue.getState().ops;
    expect(ops).toHaveLength(1);
    expect(ops[0]!.userId).toBe('u2');
  });
});

describe('syncQueue.retryAll', () => {
  it('resets nextAttemptAt to now for all ops of the user', () => {
    useSyncQueue.getState().enqueue({ ...base(), kind: 'create', recordId: 't1' });
    useSyncQueue.getState().enqueue({ ...base(), kind: 'create', recordId: 't2' });
    const future = Date.now() + 10 * 60 * 1000;
    // Fail both ops with a distant backoff
    const [op1, op2] = useSyncQueue.getState().ops;
    useSyncQueue.getState().fail(op1!.id, 'err', future);
    useSyncQueue.getState().fail(op2!.id, 'err', future);
    // Ops are in the future before retryAll
    const before = useSyncQueue.getState().ops;
    expect(before.every((o) => o.nextAttemptAt >= future)).toBe(true);

    useSyncQueue.getState().retryAll(UID);

    const after = useSyncQueue.getState().ops;
    expect(after).toHaveLength(2);
    expect(after.every((o) => o.nextAttemptAt <= Date.now())).toBe(true);
  });

  it('does not touch ops of other users', () => {
    useSyncQueue.getState().enqueue({ ...base(), kind: 'create', recordId: 't1' });
    useSyncQueue.getState().enqueue({ ...base(), userId: 'other', kind: 'create', recordId: 't2' });
    const future = Date.now() + 10 * 60 * 1000;
    useSyncQueue.getState().fail(useSyncQueue.getState().ops[0]!.id, 'err', future);
    useSyncQueue.getState().fail(useSyncQueue.getState().ops[1]!.id, 'err', future);

    useSyncQueue.getState().retryAll(UID);

    const after = useSyncQueue.getState().ops;
    const userOp = after.find((o) => o.userId === UID);
    const otherOp = after.find((o) => o.userId === 'other');
    expect(userOp!.nextAttemptAt).toBeLessThanOrEqual(Date.now());
    expect(otherOp!.nextAttemptAt).toBeGreaterThan(Date.now());
  });
});

describe('selectors', () => {
  it('selectPendingCount counts only the given user', () => {
    useSyncQueue.getState().enqueue({ ...base(), userId: 'u1', kind: 'create', recordId: 't1' });
    useSyncQueue.getState().enqueue({ ...base(), userId: 'u1', kind: 'create', recordId: 't2' });
    useSyncQueue.getState().enqueue({ ...base(), userId: 'u2', kind: 'create', recordId: 't3' });
    expect(selectPendingCount('u1')(useSyncQueue.getState())).toBe(2);
    expect(selectPendingCount('u2')(useSyncQueue.getState())).toBe(1);
    expect(selectPendingCount(null)(useSyncQueue.getState())).toBe(0);
  });

  it('selectPendingCount leaves out a write on its first attempt, and any behind it', () => {
    const queue = useSyncQueue.getState();
    const count = () => selectPendingCount(UID)(useSyncQueue.getState());
    const edit = (title: string) =>
      queue.enqueue({ ...base(), kind: 'update', recordId: H1, payload: { title } });
    edit('a');
    const op = queue.claim(useSyncQueue.getState().ops[0]!)!;
    edit('b');
    expect(count()).toBe(0);
    // Signing out now would still lose them.
    expect(unsyncedCount(UID)).toBe(2);

    queue.fail(op.id, 'Failed to fetch', Date.now(), false);
    expect(count()).toBe(2);
    queue.claim(op);
    expect(count()).toBe(2); // and does not blink while it is tried again
  });

  it('readyOps respects nextAttemptAt', () => {
    useSyncQueue.getState().enqueue({ ...base(), kind: 'create', recordId: 't1' });
    const opId = useSyncQueue.getState().ops[0]!.id;
    useSyncQueue.getState().fail(opId, 'transient', Date.now() + 10_000);
    const now = Date.now();
    expect(readyOps(useSyncQueue.getState().ops, UID, now)).toHaveLength(0);
    expect(readyOps(useSyncQueue.getState().ops, UID, now + 20_000)).toHaveLength(1);
  });
});

describe('enqueueMissingCreates', () => {
  it('queues a create for each record the server has never seen', () => {
    enqueueMissingCreates(
      'habits',
      [
        { id: H1, userId: UID },
        { id: H2, userId: UID },
      ],
      UID,
    );
    const ops = useSyncQueue.getState().ops;
    expect(ops).toHaveLength(2);
    expect(ops.map((o) => o.recordId)).toEqual([H1, H2]);
    expect(ops.every((o) => o.kind === 'create' && o.entity === 'habits')).toBe(true);
  });

  it('re-stamps records created before sign-in with the real user id', () => {
    enqueueMissingCreates('routines', [{ id: H1, userId: 'local' }], UID);
    const op = useSyncQueue.getState().ops[0]!;
    expect(op.userId).toBe(UID);
    expect(op.payload.userId).toBe(UID);
  });

  it('leaves records that already have a queued op alone', () => {
    useSyncQueue.getState().enqueue({ ...base(), entity: 'habits', kind: 'update', recordId: H1 });
    enqueueMissingCreates('habits', [{ id: H1, userId: UID }], UID);
    expect(useSyncQueue.getState().ops).toHaveLength(1);
    expect(useSyncQueue.getState().ops[0]!.kind).toBe('update');
  });

  it('ignores a queued op for the same id under a different entity', () => {
    useSyncQueue.getState().enqueue({ ...base(), kind: 'create', recordId: H1 });
    enqueueMissingCreates('habits', [{ id: H1, userId: UID }], UID);
    expect(useSyncQueue.getState().ops).toHaveLength(2);
  });

  it('is a no-op when nothing is pending', () => {
    enqueueMissingCreates('habits', [], UID);
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });
});

describe('enqueueMissingCreates: legacy ids', () => {
  it('never queues a pre-UUID-migration id, which Postgres rejects on every retry', () => {
    enqueueMissingCreates('habits', [{ id: 'habit_lx3k9a2b', userId: UID }], UID);
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('still queues the valid records alongside a legacy one', () => {
    enqueueMissingCreates(
      'habits',
      [
        { id: 'habit_lx3k9a2b', userId: UID },
        { id: '7c1f9a20-3b4d-4e51-9a62-8d0f5c2b1e33', userId: UID },
      ],
      UID,
    );
    const ops = useSyncQueue.getState().ops;
    expect(ops).toHaveLength(1);
    expect(ops[0]!.recordId).toBe('7c1f9a20-3b4d-4e51-9a62-8d0f5c2b1e33');
  });
});

describe('syncQueue.append — batches of append-only items', () => {
  const LIMITS = { maxItems: 3, holdMs: 60_000 };
  const append = (n: number, userId = UID) =>
    useSyncQueue.getState().append('uiEvents', userId, { n }, LIMITS);
  const itemsOf = (i: number) => useSyncQueue.getState().ops[i]!.payload.items as unknown[];

  it('gathers items into one create op, held out of the next flush', () => {
    append(1);
    append(2);

    const ops = useSyncQueue.getState().ops;
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ entity: 'uiEvents', kind: 'create', userId: UID });
    expect(itemsOf(0)).toEqual([{ n: 1 }, { n: 2 }]);
    expect(readyOps(ops, UID)).toHaveLength(0);
    expect(readyOps(ops, UID, Date.now() + LIMITS.holdMs)).toHaveLength(1);
  });

  it('keys a batch by a uuid, so it survives the next launch', () => {
    append(1);
    expect(isValidUUID(useSyncQueue.getState().ops[0]!.recordId)).toBe(true);
  });

  it('releases a batch as soon as it is full, and starts the next', () => {
    [1, 2, 3, 4].forEach((n) => append(n));

    const ops = useSyncQueue.getState().ops;
    expect(ops).toHaveLength(2);
    expect(itemsOf(0)).toHaveLength(3);
    expect(itemsOf(1)).toEqual([{ n: 4 }]);
    expect(readyOps(ops, UID).map((o) => o.id)).toEqual([ops[0]!.id]);
  });

  it('never adds to the batch on the wire', () => {
    append(1);
    useSyncQueue.getState().claim(useSyncQueue.getState().ops[0]!);
    append(2);

    expect(useSyncQueue.getState().ops).toHaveLength(2);
    expect(itemsOf(0)).toEqual([{ n: 1 }]);
  });

  it('never adds to a batch the server refused, which may never land', () => {
    append(1);
    const [batch] = useSyncQueue.getState().ops;
    useSyncQueue.getState().fail(batch!.id, 'violates check constraint', Date.now() + 5_000);
    append(2);

    expect(useSyncQueue.getState().ops).toHaveLength(2);
    expect(itemsOf(0)).toEqual([{ n: 1 }]);
  });

  it('keeps adding to a batch that only lost its connection, without cutting its backoff', () => {
    append(1);
    const [batch] = useSyncQueue.getState().ops;
    const later = Date.now() + 15_000;
    useSyncQueue.getState().fail(batch!.id, 'Failed to fetch', later, false);
    [2, 3].forEach((n) => append(n));

    const ops = useSyncQueue.getState().ops;
    expect(ops).toHaveLength(1);
    expect(itemsOf(0)).toHaveLength(3);
    expect(ops[0]!.nextAttemptAt).toBe(later);
  });

  it('keeps each account’s batch to itself', () => {
    append(1);
    append(2, 'user_2');

    expect(useSyncQueue.getState().ops.map((o) => o.userId)).toEqual([UID, 'user_2']);
  });

  it('persists every item as it is added', async () => {
    await AsyncStorage.clear();
    append(1);
    append(2);
    // `persist` writes without awaiting; let it land.
    await new Promise((resolve) => setImmediate(resolve));

    const stored = JSON.parse((await AsyncStorage.getItem('@lifeos/sync-queue-v1')) ?? '[]');
    expect(stored[0].payload.items).toEqual([{ n: 1 }, { n: 2 }]);
  });
});

describe('syncQueue.release', () => {
  it('makes a held batch due now', () => {
    useSyncQueue.getState().append('uiEvents', UID, { n: 1 }, { maxItems: 100, holdMs: 60_000 });
    useSyncQueue.getState().release('uiEvents', UID);

    expect(readyOps(useSyncQueue.getState().ops, UID)).toHaveLength(1);
  });

  it('leaves a batch in backoff, and other entities, on their schedule', () => {
    const later = Date.now() + 60_000;
    useSyncQueue.getState().append('uiEvents', UID, { n: 1 }, { maxItems: 100, holdMs: 60_000 });
    const [batch] = useSyncQueue.getState().ops;
    useSyncQueue.getState().fail(batch!.id, 'Failed to fetch', later, false);
    useSyncQueue.getState().enqueue({ ...base(), kind: 'update', recordId: H1 });
    useSyncQueue.setState({
      ops: useSyncQueue
        .getState()
        .ops.map((o) => (o.entity === 'tasks' ? { ...o, nextAttemptAt: later } : o)),
    });

    useSyncQueue.getState().release('uiEvents', UID);

    expect(useSyncQueue.getState().ops.map((o) => o.nextAttemptAt)).toEqual([later, later]);
  });
});

describe('usage batches are not the user’s writes', () => {
  it('are left out of the pending and unsynced counts', () => {
    useSyncQueue.getState().append('uiEvents', UID, { n: 1 }, { maxItems: 100, holdMs: 60_000 });
    expect(selectPendingCount(UID)(useSyncQueue.getState())).toBe(0);
    expect(unsyncedCount(UID)).toBe(0);

    useSyncQueue.getState().enqueue({ ...base(), kind: 'update', recordId: H1 });
    expect(selectPendingCount(UID)(useSyncQueue.getState())).toBe(1);
    expect(unsyncedCount(UID)).toBe(1);
  });

  it('are left out of the count when set aside, too', () => {
    useSyncQueue.getState().append('uiEvents', UID, { n: 1 }, { maxItems: 100, holdMs: 60_000 });
    useSyncQueue.getState().retire(useSyncQueue.getState().ops[0]!.id, 'refused');

    expect(useSyncQueue.getState().retired).toHaveLength(1);
    expect(unsyncedCount(UID)).toBe(0);
  });
});
