/**
 * The property the whole sync design rests on, tested against arbitrary
 * interleavings rather than the handful anyone thought to write down.
 *
 * Why this exists next to syncQueue.test.ts and syncEngine.test.ts
 *
 * Those suites test the rules: dedupe collapses consecutive updates, eight
 * refusals retire an op, a lost connection does not count. All true, all
 * example-based, and all chosen by the same person who wrote the code — so they
 * cover the orderings that occurred to someone. The bug fixed in 5deebc0 (an
 * edit made on Monday overwriting one made on Thursday because it *synced*
 * later) was exactly the kind that lives in an ordering nobody pictured.
 *
 * So: state the guarantee as one sentence, generate thousands of histories, and
 * let the generator look for the ordering that breaks it.
 *
 *   docs/sync.md, guarantee 4 — "The later edit wins, whichever device it came
 *   from and whenever it arrives."
 *
 * What is real here and what is modelled
 *
 * Real, imported, and the thing actually under test:
 *   • `updateIfNotStale` — the conditional write that decides a race
 *   • `mergeByUpdatedAt` — the load-time merge that decides the other half
 *
 * Modelled, because they are the harness rather than the subject:
 *   • Postgres, as one row behind the same PostgREST call shape the real client
 *     makes (`.update().match().lt().select()`, `.select().match().maybeSingle()`),
 *     with the trigger that decides `updated_at` (migration 0072)
 *   • a device — local copy, a queue of unsent edits, and a flush that drains it
 *
 * A model that re-implemented the merge would only prove the model agrees with
 * itself, so neither of the two functions above is re-stated anywhere below.
 */

interface Row {
  id: string;
  title: string;
  updated_at: string;
}

let mockServerRows: Row[] = [];
/** The server's clock, for a history told in minutes: after all of it. */
const mockNow = '2026-09-02T00:00:00.000Z';
/** Migration 0072: a time that moves the row forward is kept, any other is not. */
function mockWrite(row: Row, columns: Record<string, unknown>) {
  const forward = String(columns.updated_at) > row.updated_at;
  Object.assign(row, columns, !forward && { updated_at: mockNow });
}

/**
 * The slice of PostgREST these calls use. Deliberately the same harness shape as
 * `conditionalUpdate.test.ts` — if the real client's call shape ever drifts from
 * this, both suites should go red together rather than one quietly passing.
 */
function mockSupabase() {
  return {
    from() {
      const state: { payload?: Record<string, unknown>; id?: string } = {};
      let inTime = (_heldAt: string) => true;
      const builder = {
        update(payload: Record<string, unknown>) {
          state.payload = payload;
          return builder;
        },
        select() {
          return builder;
        },
        match(key: { id: string }) {
          state.id = key.id;
          return builder;
        },
        lt(_column: string, value: string) {
          inTime = (heldAt) => heldAt < value;
          return builder;
        },
        lte(_column: string, value: string) {
          inTime = (heldAt) => heldAt <= value;
          return builder;
        },
        maybeSingle() {
          return Promise.resolve({
            data: mockServerRows.find((r) => r.id === state.id) ?? null,
            error: null,
          });
        },
        then(resolve: (r: { data: Row[] | null; error: null }) => void) {
          const match = mockServerRows.find((r) => r.id === state.id && inTime(r.updated_at));
          if (match && state.payload) mockWrite(match, state.payload);
          resolve({ data: match ? [match] : [], error: null });
        },
      };
      return builder;
    },
  };
}

jest.mock('./supabase', () => ({
  get supabase() {
    return mockSupabase();
  },
  isSupabaseConfigured: true,
}));
jest.mock('@/store/currentUser', () => ({ currentUserId: () => 'user-1' }));

import fc from 'fast-check';

import { mergeByUpdatedAt } from '@/utils/lww';

import { updateIfNotStale } from './conditionalUpdate';
import { useConflictLog } from './conflictLog';

const RECORD = 't1';
/** Logical minutes from here, so an ISO string sorts the way the clock does. */
const EPOCH = Date.parse('2026-09-01T00:00:00.000Z');
const at = (minute: number) => new Date(EPOCH + minute * 60_000).toISOString();

/** One device's view of the record, plus whatever it has not managed to send. */
interface Device {
  local: Row;
  outbox: Row[];
}

function deviceAt(start: Row): Device {
  return { local: { ...start }, outbox: [] };
}

/** An edit: applied locally at once, queued for whenever the network returns. */
function edit(device: Device, title: string, editedAt: string) {
  device.local = { ...device.local, title, updated_at: editedAt };
  device.outbox.push({ ...device.local });
}

/**
 * Send everything this device is holding, oldest first.
 *
 * Mirrors what the real stack does with the result: the row comes back, the flag
 * does not change the local copy, and a refused write is not retried — the next
 * load is what adopts the winner. That last part is the half the old bug lived
 * in, so the model must not quietly "fix" it by assigning the returned row here.
 *
 * `answered: false` is the app closed before the answers came. Everything arrived,
 * and nothing here knows it, so all of it is sent again next time.
 */
async function flush(device: Device, answered = true) {
  for (const queued of device.outbox) {
    await updateIfNotStale<Row>(
      'tasks',
      RECORD,
      { title: queued.title, updated_at: queued.updated_at },
      queued.updated_at,
      { entity: 'tasks', edit: { title: queued.title } },
    );
  }
  if (answered) device.outbox = [];
}

/** What a store's `load()` does: take the server list and merge by timestamp. */
function load(device: Device) {
  const remote = mockServerRows.map((r) => ({ ...r }));
  const merged = mergeByUpdatedAt(
    [{ id: device.local.id, updatedAt: device.local.updated_at, row: device.local }],
    remote.map((r) => ({ id: r.id, updatedAt: r.updated_at, row: r })),
  );
  const winner = merged.find((m) => m.id === RECORD);
  if (winner) device.local = { ...winner.row };
}

/** A generated history: who edited, when, and when each device got to sync. */
type Step =
  | { kind: 'edit'; device: 0 | 1; minute: number }
  | { kind: 'flush'; device: 0 | 1; answered: boolean };

const arbSteps: fc.Arbitrary<Step[]> = fc.array(
  fc.oneof(
    fc.record({
      kind: fc.constant('edit' as const),
      device: fc.constantFrom(0 as const, 1 as const),
      minute: fc.integer({ min: 1, max: 40 }),
    }),
    fc.record({
      kind: fc.constant('flush' as const),
      device: fc.constantFrom(0 as const, 1 as const),
      answered: fc.boolean(),
    }),
  ),
  { minLength: 1, maxLength: 24 },
);

describe('two devices converge on the latest edit', () => {
  beforeEach(() => {
    useConflictLog.setState({ conflicts: [], hydrated: true });
  });

  it('whatever order the edits are made and the flushes happen', async () => {
    await fc.assert(
      fc.asyncProperty(arbSteps, async (steps) => {
        const start: Row = { id: RECORD, title: 'original', updated_at: at(0) };
        mockServerRows = [{ ...start }];
        useConflictLog.setState({ conflicts: [], hydrated: true });

        const devices: [Device, Device] = [deviceAt(start), deviceAt(start)];

        // Two edits in the same minute are a tie, and a tie has no "later" —
        // the guarantee says nothing about which should win, so histories that
        // contain one are not counter-examples to it. They are covered by their
        // own test below, where the question is whether the two halves of the
        // system at least agree.
        const minutes = steps.filter((s) => s.kind === 'edit').map((s) => s.minute);
        fc.pre(new Set(minutes).size === minutes.length);

        let latest: { minute: number; title: string } | null = null;
        let n = 0;
        for (const step of steps) {
          if (step.kind === 'edit') {
            const title = `edit-${n++}`;
            edit(devices[step.device], title, at(step.minute));
            if (!latest || step.minute > latest.minute) latest = { minute: step.minute, title };
          } else {
            await flush(devices[step.device], step.answered);
          }
        }

        // However the history ended, both devices eventually get online and
        // reload. That is the moment the guarantee is about.
        await flush(devices[0]);
        await flush(devices[1]);
        load(devices[0]);
        load(devices[1]);

        const expected = latest ? latest.title : 'original';
        expect(devices[0].local.title).toBe(expected);
        expect(devices[1].local.title).toBe(expected);
        expect(mockServerRows[0]!.title).toBe(expected);
      }),
      // Fixed seed: a property test that picks a new sample every run is a test
      // that fails on somebody else's commit. `npx jest -t converge` with the
      // seed changed is how to go looking for more.
      { numRuns: 500, seed: 42 },
    );
  });

  it('records a conflict exactly when an edit is refused, and never otherwise', async () => {
    // The log is a claim about history, so it has to track the thing it claims:
    // every refused write leaves a record, and no accepted write leaves one.
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 1, max: 12 }), { minLength: 2, maxLength: 8 }),
        async (minutes) => {
          mockServerRows = [{ id: RECORD, title: 'original', updated_at: at(0) }];
          useConflictLog.setState({ conflicts: [], hydrated: true });

          const unique = [...new Set(minutes)];
          fc.pre(unique.length === minutes.length);

          // Sent in the order given; refused whenever the server already holds
          // something strictly newer.
          let highWater = 0;
          let expectedRefusals = 0;
          const device = deviceAt({ id: RECORD, title: 'original', updated_at: at(0) });
          for (const [i, minute] of minutes.entries()) {
            edit(device, `edit-${i}`, at(minute));
            await flush(device);
            if (minute < highWater) expectedRefusals++;
            else highWater = minute;
          }

          expect(useConflictLog.getState().conflicts).toHaveLength(expectedRefusals);
        },
      ),
      { numRuns: 300, seed: 42 },
    );
  });

  it('two edits in the same instant leave the server and both devices agreeing', async () => {
    // A tie has no later edit, so "the later one wins" says nothing. What must
    // still hold is that the two halves of the system do not disagree: the
    // write path and the load-time merge both have to settle on one row, or the
    // devices flip between versions on every reload.
    const tie = at(5);
    mockServerRows = [{ id: RECORD, title: 'original', updated_at: at(0) }];

    const a = deviceAt(mockServerRows[0]!);
    const b = deviceAt(mockServerRows[0]!);
    edit(a, 'from A', tie);
    edit(b, 'from B', tie);

    await flush(a);
    await flush(b);
    load(a);
    load(b);

    expect(a.local.title).toBe(b.local.title);
    expect(a.local.title).toBe(mockServerRows[0]!.title);
    // A different edit stamped at the same instant is applied rather than
    // dropped, so the second one to arrive is the one that stands.
    expect(mockServerRows[0]!.title).toBe('from B');
  });
});
