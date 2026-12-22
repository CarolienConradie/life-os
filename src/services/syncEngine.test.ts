// Force the engine's isSupabaseConfigured guard to pass without touching a real
// Supabase client. The actual client construction is skipped by the mock below.
jest.mock('./supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {},
}));

// Silence the Sentry pipeline — it dynamic-imports the wrapper, which then
// dynamic-requires @sentry/react-native (not installed in tests).
jest.mock('./sentry', () => ({
  captureException: jest.fn(),
  setUser: jest.fn(),
  initSentry: jest.fn(),
  captureMessage: jest.fn(),
  isSentryEnabled: false,
}));

// Programmable service mocks — each test wires the implementation it needs.
// NOTE: variable names must be prefixed with "mock" so jest.mock() hoisting can
//       reference them in the factory (https://jestjs.io/docs/manual-mocks).
const mockTasksCreate = jest.fn();
const mockTasksUpdate = jest.fn();
const mockTasksRemove = jest.fn();
const mockMorningUpsert = jest.fn();
const mockDailyStateUpsert = jest.fn();
const mockRitualSkipRemove = jest.fn();

jest.mock('./tasksService', () => ({
  tasksService: {
    list: jest.fn(),
    create: (...args: unknown[]) => mockTasksCreate(...args),
    update: (...args: unknown[]) => mockTasksUpdate(...args),
    remove: (...args: unknown[]) => mockTasksRemove(...args),
  },
}));

jest.mock('./morningService', () => ({
  morningService: {
    list: jest.fn(),
    upsert: (...args: unknown[]) => mockMorningUpsert(...args),
  },
}));

// Prevent the rest of the entity handlers from touching real services when
// they're accidentally invoked. Any test that needs them can override.
jest.mock('./habitsService', () => ({
  habitsService: { list: jest.fn(), create: jest.fn(), update: jest.fn(), remove: jest.fn() },
}));
jest.mock('./routinesService', () => ({
  routinesService: { list: jest.fn(), create: jest.fn(), update: jest.fn(), remove: jest.fn() },
}));
jest.mock('./reflectionService', () => ({
  reflectionService: { list: jest.fn(), upsert: jest.fn() },
}));
jest.mock('./moodService', () => ({
  moodService: { list: jest.fn(), create: jest.fn(), remove: jest.fn() },
}));
jest.mock('./ritualSkipService', () => ({
  ritualSkipService: {
    list: jest.fn(),
    upsert: jest.fn(),
    remove: (...args: unknown[]) => mockRitualSkipRemove(...args),
  },
}));
jest.mock('./dayContextService', () => ({
  dayContextService: { list: jest.fn(), create: jest.fn(), update: jest.fn(), remove: jest.fn() },
}));
jest.mock('./dailyStateService', () => ({
  dailyStateService: {
    list: jest.fn(),
    upsert: (...args: unknown[]) => mockDailyStateUpsert(...args),
  },
}));
const mockUiEventsInsert = jest.fn();
jest.mock('./uiEventsService', () => ({
  uiEventsService: { insert: (...args: unknown[]) => mockUiEventsInsert(...args) },
}));

import { flush, syncEngine } from './syncEngine';
import { useSyncQueue } from './syncQueue';

const UID = 'user_1';

beforeEach(() => {
  useSyncQueue.setState({ ops: [], retired: [], sending: new Set(), hydrated: true });
  mockTasksCreate.mockReset();
  mockTasksUpdate.mockReset();
  mockTasksRemove.mockReset();
  mockMorningUpsert.mockReset();
});

describe('syncEngine.flush', () => {
  it('acks a successful create and empties the queue', async () => {
    mockTasksCreate.mockResolvedValue({ id: 't1' });
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'create',
      recordId: 't1',
      userId: UID,
      payload: { title: 'A' },
    });

    await flush(UID);

    expect(mockTasksCreate).toHaveBeenCalledTimes(1);
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('fails and schedules a backoff on service error', async () => {
    mockTasksUpdate.mockRejectedValue(new Error('boom'));
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'update',
      recordId: 't1',
      userId: UID,
      payload: { title: 'B' },
    });
    const before = Date.now();

    await flush(UID);

    const op = useSyncQueue.getState().ops[0]!;
    expect(op.attempts).toBe(1);
    expect(op.lastError).toBe('boom');
    // Backoff schedule is at least 1s; nextAttemptAt should be pushed into the future.
    expect(op.nextAttemptAt).toBeGreaterThan(before);
  });

  /**
   * The schedule docs/sync.md publishes, asserted one failure at a time.
   *
   * It was previously covered only by "nextAttemptAt is in the future", which is
   * true of every possible schedule — so when docs/architecture.md claimed the
   * first retry was 1s and the code waited 5s, nothing failed. The numbers below
   * are the documented ones; changing the schedule should break this test and
   * send whoever changed it to the two docs that state it.
   */
  it('waits the documented interval after each failure', async () => {
    const DOCUMENTED_MS = [5_000, 15_000, 60_000, 5 * 60_000, 15 * 60_000, 30 * 60_000];

    mockTasksUpdate.mockRejectedValue(new Error('boom'));
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'update',
      recordId: 't1',
      userId: UID,
      payload: { title: 'B' },
    });

    for (const [i, expected] of DOCUMENTED_MS.entries()) {
      // Make the op due again without advancing the clock, so the delay measured
      // below is the one the engine just chose rather than one plus real elapsed
      // time.
      useSyncQueue.setState({
        ops: useSyncQueue.getState().ops.map((o) => ({ ...o, nextAttemptAt: 0 })),
      });
      const before = Date.now();

      await flush(UID);

      const op = useSyncQueue.getState().ops[0]!;
      expect(op.attempts).toBe(i + 1);
      // `Date.now()` moves during the flush, so allow the elapsed milliseconds
      // rather than asserting an exact sum.
      expect(op.nextAttemptAt - before).toBeGreaterThanOrEqual(expected);
      expect(op.nextAttemptAt - before).toBeLessThan(expected + 1_000);
    }

    // The last interval is the cap: a seventh failure waits the same 30 minutes.
    useSyncQueue.setState({
      ops: useSyncQueue.getState().ops.map((o) => ({ ...o, nextAttemptAt: 0 })),
    });
    const before = Date.now();
    await flush(UID);
    const capped = useSyncQueue.getState().ops[0]!;
    expect(capped.attempts).toBe(DOCUMENTED_MS.length + 1);
    expect(capped.nextAttemptAt - before).toBeGreaterThanOrEqual(30 * 60_000);
    expect(capped.nextAttemptAt - before).toBeLessThan(30 * 60_000 + 1_000);
  });

  it('a rejection that is not an Error fails only its own op', async () => {
    mockTasksCreate
      .mockResolvedValueOnce({})
      .mockImplementationOnce(() => Promise.reject(null))
      .mockResolvedValueOnce({});
    for (const id of ['t1', 't2', 't3']) {
      useSyncQueue.getState().enqueue({
        entity: 'tasks',
        kind: 'create',
        recordId: id,
        userId: UID,
        payload: { title: id },
      });
    }

    await expect(flush(UID)).resolves.toBeUndefined();

    const ops = useSyncQueue.getState().ops;
    expect(ops.map((o) => [o.recordId, o.attempts, o.lastError])).toEqual([['t2', 1, 'unknown']]);
  });

  it('delivers an edit made while the same record is already being sent', async () => {
    let release!: () => void;
    mockTasksUpdate
      .mockImplementationOnce(() => new Promise<void>((r) => (release = r)))
      .mockResolvedValue({});
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'update',
      recordId: 't1',
      userId: UID,
      payload: { title: 'first' },
    });

    const running = flush(UID); // "first" is now on the wire
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'update',
      recordId: 't1',
      userId: UID,
      payload: { title: 'second' },
    });
    release();
    await running;
    await flush(UID, true);

    expect(mockTasksUpdate.mock.calls.map((c) => (c[1] as { title: string }).title)).toEqual([
      'first',
      'second',
    ]);
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('keeps a newer edit behind an older one that failed into backoff', async () => {
    let fail!: (e: Error) => void;
    mockTasksUpdate
      .mockImplementationOnce(() => new Promise((_, rej) => (fail = rej)))
      .mockResolvedValue({});
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'update',
      recordId: 't1',
      userId: UID,
      payload: { title: 'older' },
    });

    const running = flush(UID);
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'update',
      recordId: 't1',
      userId: UID,
      payload: { title: 'newer' },
    });
    fail(new TypeError('Network request failed')); // "older" goes into backoff
    await running;
    await flush(UID); // "newer" is due, "older" is not — "newer" must still wait
    expect(mockTasksUpdate).toHaveBeenCalledTimes(1);

    await flush(UID, true); // connection back: older first, then newer
    await flush(UID, true);
    expect(mockTasksUpdate.mock.calls.map((c) => (c[1] as { title: string }).title)).toEqual([
      'older',
      'older',
      'newer',
    ]);
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('still deletes a record whose create was being sent when it was deleted', async () => {
    let release!: () => void;
    mockTasksCreate.mockImplementationOnce(() => new Promise<void>((r) => (release = r)));
    mockTasksRemove.mockResolvedValue(undefined);
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'create',
      recordId: 't1',
      userId: UID,
      payload: { title: 'A' },
    });

    const running = flush(UID); // the create is now on the wire
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'delete',
      recordId: 't1',
      userId: UID,
      payload: {},
    });
    release();
    await running;
    await flush(UID, true);

    expect(mockTasksRemove).toHaveBeenCalledWith('t1');
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('acks an update that matches no rows (PGRST116) instead of retrying', async () => {
    // `.single()` writes that return 0 rows raise this PostgREST error — e.g.
    // updating a row already deleted on another device. It's a no-op, not a
    // failure: retrying can never match a row that doesn't exist.
    mockTasksUpdate.mockRejectedValue(
      new Error('Cannot coerce the result to a single JSON object'),
    );
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'update',
      recordId: 't1',
      userId: UID,
      payload: { title: 'B' },
    });

    await flush(UID);

    expect(mockTasksUpdate).toHaveBeenCalledTimes(1);
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('acks a create that returns 0 rows (PGRST116) since the write landed', async () => {
    mockTasksCreate.mockRejectedValue(
      new Error('Cannot coerce the result to a single JSON object'),
    );
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'create',
      recordId: 't1',
      userId: UID,
      payload: { title: 'A' },
    });

    await flush(UID);

    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('routes upsert to the correct handler', async () => {
    mockMorningUpsert.mockResolvedValue({ id: 'm1' });
    useSyncQueue.getState().enqueue({
      entity: 'morning',
      kind: 'upsert',
      recordId: 'm1',
      userId: UID,
      payload: { date: '2026-07-08', dailyIntention: 'move gently' },
    });

    await flush(UID);

    expect(mockMorningUpsert).toHaveBeenCalledTimes(1);
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('routes a daily state check-in to its upsert handler', async () => {
    // The research entity is upsert-only and keyed by (date, slot); a missing
    // handler would strand every state answer written offline, which is how
    // mood check-ins were lost before migration 0018.
    mockDailyStateUpsert.mockResolvedValue({ id: 's1' });
    useSyncQueue.getState().enqueue({
      entity: 'dailyState',
      kind: 'upsert',
      recordId: 's1',
      userId: UID,
      payload: { eventDate: '2026-08-26', slot: 'morning', mood: 7 },
    });

    await flush(UID);

    expect(mockDailyStateUpsert).toHaveBeenCalledTimes(1);
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('deletes a ritual skip by its natural key, not by recordId', async () => {
    // ritual_skips is keyed (user, date, ritual) and the client may never have
    // seen the server's row id — so the delete handler has to read the key off
    // the payload rather than treating recordId as an id.
    mockRitualSkipRemove.mockResolvedValue(undefined);
    useSyncQueue.getState().enqueue({
      entity: 'ritualSkip',
      kind: 'delete',
      recordId: '2026-08-26#evening',
      userId: UID,
      payload: { userId: UID, date: '2026-08-26', ritual: 'evening' },
    });

    await flush(UID);

    expect(mockRitualSkipRemove).toHaveBeenCalledWith(UID, '2026-08-26', 'evening');
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('routes delete to the handler.remove path', async () => {
    mockTasksRemove.mockResolvedValue(undefined);
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'delete',
      recordId: 't1',
      userId: UID,
      payload: {},
    });

    await flush(UID);

    expect(mockTasksRemove).toHaveBeenCalledWith('t1');
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('routes restore through create', async () => {
    mockTasksCreate.mockResolvedValue({ id: 't1' });
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'restore',
      recordId: 't1',
      userId: UID,
      payload: { title: 'X' },
    });

    await flush(UID);

    expect(mockTasksCreate).toHaveBeenCalledTimes(1);
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('ignores ops belonging to a different user', async () => {
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'create',
      recordId: 't1',
      userId: 'other_user',
      payload: {},
    });

    await flush(UID);

    expect(mockTasksCreate).not.toHaveBeenCalled();
    expect(useSyncQueue.getState().ops).toHaveLength(1);
  });

  it('coalesces concurrent flushes', async () => {
    let resolveIt: (v: unknown) => void = () => {};
    mockTasksCreate.mockImplementation(
      () =>
        new Promise((r) => {
          resolveIt = r;
        }),
    );
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'create',
      recordId: 't1',
      userId: UID,
      payload: {},
    });

    const a = flush(UID);
    const b = flush(UID);
    expect(a).toBe(b); // returns the same in-flight promise
    resolveIt({ id: 't1' });
    await a;
    expect(mockTasksCreate).toHaveBeenCalledTimes(1);
  });

  it('skips ops whose nextAttemptAt is still in the future', async () => {
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'create',
      recordId: 't1',
      userId: UID,
      payload: {},
    });
    const opId = useSyncQueue.getState().ops[0]!.id;
    // Hold it out for 10 minutes.
    useSyncQueue.getState().fail(opId, 'transient', Date.now() + 10 * 60 * 1000);

    await flush(UID);

    expect(mockTasksCreate).not.toHaveBeenCalled();
    // Still in the queue, still 1 attempt.
    expect(useSyncQueue.getState().ops).toHaveLength(1);
    expect(useSyncQueue.getState().ops[0]!.attempts).toBe(1);
  });

  it('force=true retries ops even when nextAttemptAt is in the future', async () => {
    mockTasksCreate.mockResolvedValue({ id: 't1' });
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'create',
      recordId: 't1',
      userId: UID,
      payload: { title: 'force-me' },
    });
    const opId = useSyncQueue.getState().ops[0]!.id;
    // Hold it out for 10 minutes — a normal flush would skip it.
    useSyncQueue.getState().fail(opId, 'transient', Date.now() + 10 * 60 * 1000);

    await flush(UID, true);

    // force should reset nextAttemptAt and retry immediately
    expect(mockTasksCreate).toHaveBeenCalledTimes(1);
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });
});

describe('syncEngine.send', () => {
  const edit = (recordId: string, title: string) =>
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'update',
      recordId,
      userId: UID,
      payload: { title },
    });
  const send = (recordId: string) => syncEngine.send({ userId: UID, entity: 'tasks', recordId });
  const sent = () => mockTasksUpdate.mock.calls.map((c) => (c[1] as { title: string }).title);

  it('carries on to what was added while it was sending, one at a time', async () => {
    let answer!: () => void;
    mockTasksUpdate
      .mockImplementationOnce(() => new Promise<void>((r) => (answer = r)))
      .mockResolvedValue({});
    edit('t1', 'first');
    const sending = send('t1');
    edit('t1', 'second');
    await send('t1'); // the first call has the record
    await flush(UID); // and so does a tick
    expect(sent()).toEqual(['first']);

    answer();
    await sending;
    expect(sent()).toEqual(['first', 'second']);
    expect(useSyncQueue.getState().ops).toEqual([]);
  });

  it('does not hold up another record', async () => {
    mockTasksUpdate.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValue({});
    edit('t1', 'stuck');
    edit('t2', 'fine');
    void send('t1');
    await send('t2');
    expect(useSyncQueue.getState().ops.map((o) => o.recordId)).toEqual(['t1']);
  });

  it('tries a write in backoff again when the user changes the record', async () => {
    mockTasksUpdate.mockRejectedValueOnce(new TypeError('Network request failed'));
    edit('t1', 'offline');
    await send('t1');
    expect(useSyncQueue.getState().ops[0]!.nextAttemptAt).toBeGreaterThan(Date.now());

    mockTasksUpdate.mockResolvedValue({});
    edit('t1', 'online');
    await send('t1');
    expect(sent()).toEqual(['offline', 'online']);
    expect(useSyncQueue.getState().ops).toEqual([]);
  });

  it('sends nothing more for an account that signs out meanwhile', async () => {
    let answer!: () => void;
    mockTasksUpdate.mockImplementationOnce(() => new Promise<void>((r) => (answer = r)));
    edit('t1', 'first');
    const sending = send('t1');
    edit('t1', 'second');
    useSyncQueue.getState().clearForUser(UID);
    answer();
    await sending;
    expect(sent()).toEqual(['first']);
  });
});

describe('syncEngine retirement', () => {
  it('keeps a write through eight "retry now" taps with no connection', async () => {
    mockTasksUpdate.mockRejectedValue(new TypeError('Network request failed'));
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'update',
      recordId: 't1',
      userId: UID,
      payload: { title: 'B' },
    });

    for (let i = 0; i < 8; i++) await flush(UID, true);

    expect(useSyncQueue.getState().ops).toHaveLength(1);
    expect(useSyncQueue.getState().retired).toHaveLength(0);
  });

  it('keeps a write through a day offline with the app open', async () => {
    let now = Date.parse('2026-09-15T08:00:00Z');
    const spy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      mockTasksUpdate.mockRejectedValue(new Error('TypeError: Failed to fetch'));
      useSyncQueue.getState().enqueue({
        entity: 'tasks',
        kind: 'update',
        recordId: 't1',
        userId: UID,
        payload: { title: 'B' },
      });
      // The engine ticks every 10 seconds; 24 hours of ticks.
      for (let t = 0; t < 24 * 360; t++) {
        now += 10_000;
        await flush(UID);
      }
      expect(useSyncQueue.getState().ops).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('sets a write aside, rather than deleting it, once the server has refused it eight times', async () => {
    mockTasksUpdate.mockRejectedValue(new Error('violates check constraint'));
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'update',
      recordId: 't1',
      userId: UID,
      payload: { title: 'B' },
    });

    for (let i = 0; i < 8; i++) await flush(UID, true);

    const { ops, retired } = useSyncQueue.getState();
    expect(ops).toHaveLength(0);
    expect(retired).toHaveLength(1);
    expect(retired[0]).toMatchObject({ recordId: 't1', lastError: 'violates check constraint' });
  });

  it('retires an op after MAX_ATTEMPTS instead of retrying forever', async () => {
    mockTasksUpdate.mockRejectedValue(new Error('boom'));
    useSyncQueue.getState().enqueue({
      entity: 'tasks',
      kind: 'update',
      recordId: 't1',
      userId: UID,
      payload: { title: 'B' },
    });

    // Drive it right up to the threshold; the op must survive each of these.
    for (let i = 0; i < 7; i++) {
      useSyncQueue.setState({
        ops: useSyncQueue.getState().ops.map((o) => ({ ...o, nextAttemptAt: 0 })),
      });
      await flush(UID);
      expect(useSyncQueue.getState().ops).toHaveLength(1);
    }

    // The 8th failure crosses MAX_ATTEMPTS and drops it.
    useSyncQueue.setState({
      ops: useSyncQueue.getState().ops.map((o) => ({ ...o, nextAttemptAt: 0 })),
    });
    await flush(UID);
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('retires immediately when no handler exists for the entity/kind', async () => {
    // reflection has only an `upsert` handler — a `delete` can never run.
    useSyncQueue.getState().enqueue({
      entity: 'reflection',
      kind: 'delete',
      recordId: 'r1',
      userId: UID,
      payload: {},
    });

    await flush(UID);

    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('routes mood ops to the mood service', async () => {
    useSyncQueue.getState().enqueue({
      entity: 'mood',
      kind: 'create',
      recordId: 'm1',
      userId: UID,
      payload: { id: 'm1', mood: 4 },
    });

    await flush(UID);

    // No handler would have retired it silently; an empty queue here means the
    // mood handler ran and acked.
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });
});

describe('syncEngine: usage batches', () => {
  const LIMITS = { maxItems: 100, holdMs: 5 * 60_000 };

  it('sends a whole batch as one request, once it is due', async () => {
    mockUiEventsInsert.mockReset().mockResolvedValue(undefined);
    for (const name of ['Dashboard', 'Habits', 'Tasks']) {
      useSyncQueue.getState().append('uiEvents', UID, { name }, LIMITS);
    }

    await flush(UID);
    // Held: the batch is still collecting.
    expect(mockUiEventsInsert).not.toHaveBeenCalled();

    useSyncQueue.getState().release('uiEvents', UID);
    await flush(UID);

    expect(mockUiEventsInsert).toHaveBeenCalledTimes(1);
    expect(mockUiEventsInsert).toHaveBeenCalledWith([
      { name: 'Dashboard' },
      { name: 'Habits' },
      { name: 'Tasks' },
    ]);
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });

  it('keeps a batch recorded offline until the connection comes back', async () => {
    mockUiEventsInsert.mockReset().mockRejectedValueOnce(new TypeError('Failed to fetch'));
    useSyncQueue.getState().append('uiEvents', UID, { name: 'Dashboard' }, LIMITS);

    await flush(UID, true);
    expect(useSyncQueue.getState().ops).toHaveLength(1);
    expect(useSyncQueue.getState().ops[0]!.failures ?? 0).toBe(0);

    mockUiEventsInsert.mockResolvedValue(undefined);
    await flush(UID, true);
    expect(useSyncQueue.getState().ops).toHaveLength(0);
  });
});
