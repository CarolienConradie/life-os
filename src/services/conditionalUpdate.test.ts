/**
 * The race this exists to lose safely: a device edits a task offline on Monday
 * and only reaches the network on Friday, by which time another device has
 * edited the same task on Thursday. The Monday edit must not win.
 */
interface Row {
  id: string;
  title: string;
  updated_at: string;
}

let mockServerRows: Row[] = [];

/**
 * The slice of PostgREST these calls use: update ... eq(id) [.lte(updated_at)]
 * .select(), and select ... eq(id).maybeSingle().
 *
 * `mock`-prefixed because jest hoists the factory above every other statement
 * in the file; a plainly-named helper is undefined by the time it runs, which
 * is how a mock quietly does nothing and the test passes for no reason.
 */
function mockSupabase() {
  return {
    from() {
      const state: { payload?: Record<string, unknown>; id?: string; notAfter?: string } = {};
      const builder = {
        update(payload: Record<string, unknown>) {
          state.payload = payload;
          return builder;
        },
        select() {
          return builder;
        },
        eq(_column: string, value: string) {
          state.id = value;
          return builder;
        },
        lte(_column: string, value: string) {
          state.notAfter = value;
          return builder;
        },
        maybeSingle() {
          return Promise.resolve({
            data: mockServerRows.find((r) => r.id === state.id) ?? null,
            error: null,
          });
        },
        then(resolve: (r: { data: Row[] | null; error: null }) => void) {
          // A bare await on the builder is the update path.
          const match = mockServerRows.find(
            (r) =>
              r.id === state.id && (state.notAfter === undefined || r.updated_at <= state.notAfter),
          );
          if (match && state.payload) Object.assign(match, state.payload);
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

const UID = 'user-1';
jest.mock('@/store/currentUser', () => ({ currentUserId: () => UID }));

import { updateIfNotStale } from './conditionalUpdate';
import { useConflictLog } from './conflictLog';

const MONDAY = '2026-09-14T09:00:00.000Z';
const THURSDAY = '2026-09-17T09:00:00.000Z';

beforeEach(() => {
  mockServerRows = [{ id: 't1', title: 'from Thursday', updated_at: THURSDAY }];
});

describe('updateIfNotStale', () => {
  it('has a harness that actually writes, so the assertions below mean something', async () => {
    await updateIfNotStale<Row>('tasks', 't1', { title: 'later' }, '2026-09-30T00:00:00.000Z', {
      entity: 'tasks',
      edit: { title: 'from Monday' },
    });
    expect(mockServerRows[0]?.title).toBe('later');
  });

  it('refuses an edit older than the row the server already has', async () => {
    const { row, applied } = await updateIfNotStale<Row>(
      'tasks',
      't1',
      { title: 'from Monday', updated_at: MONDAY },
      MONDAY,
      { entity: 'tasks', edit: { title: 'from Monday' } },
    );

    expect(applied).toBe(false);
    expect(row.title).toBe('from Thursday');
    expect(mockServerRows[0]?.title).toBe('from Thursday');
  });

  it('applies an edit newer than the server row', async () => {
    const friday = '2026-09-18T09:00:00.000Z';
    const { row, applied } = await updateIfNotStale<Row>(
      'tasks',
      't1',
      { title: 'from Friday', updated_at: friday },
      friday,
      { entity: 'tasks', edit: { title: 'from Monday' } },
    );

    expect(applied).toBe(true);
    expect(row.title).toBe('from Friday');
    expect(mockServerRows[0]?.title).toBe('from Friday');
  });

  it('applies an edit made at the same instant, rather than dropping it', async () => {
    const { applied } = await updateIfNotStale<Row>(
      'tasks',
      't1',
      { title: 'same second', updated_at: THURSDAY },
      THURSDAY,
      { entity: 'tasks', edit: { title: 'from Monday' } },
    );
    expect(applied).toBe(true);
  });

  it('still reports a missing row the way the heal-by-create path expects', async () => {
    mockServerRows = [];
    await expect(
      updateIfNotStale<Row>('tasks', 'gone', { title: 'x' }, THURSDAY, {
        entity: 'tasks',
        edit: { title: 'x' },
      }),
    ).rejects.toThrow(/PGRST116/);
  });
});

/**
 * The half that used to be missing. Losing the race was always correct; the
 * defect was that nothing kept what was lost, so the user's edit disappeared on
 * the next load with no record of having existed.
 */
describe('updateIfNotStale — recording the lost edit', () => {
  beforeEach(() => {
    useConflictLog.setState({ conflicts: [], hydrated: true });
  });

  it('keeps the losing edit and the row that beat it', async () => {
    await updateIfNotStale<Row>(
      'tasks',
      't1',
      { title: 'from Monday', updated_at: MONDAY },
      MONDAY,
      { entity: 'tasks', edit: { title: 'from Monday' } },
    );

    const [conflict] = useConflictLog.getState().conflicts;
    expect(conflict).toBeDefined();
    expect(conflict!.entity).toBe('tasks');
    expect(conflict!.recordId).toBe('t1');
    expect(conflict!.userId).toBe(UID);
    expect(conflict!.losingPatch).toMatchObject({ title: 'from Monday' });
    expect(conflict!.losingEditedAt).toBe(MONDAY);
    expect(conflict!.winningRow).toMatchObject({ title: 'from Thursday' });
    expect(conflict!.winningUpdatedAt).toBe(THURSDAY);
    expect(conflict!.restoredAt).toBeUndefined();
  });

  it('records nothing when the edit wins — the normal path stays silent', async () => {
    const friday = '2026-09-18T09:00:00.000Z';
    await updateIfNotStale<Row>(
      'tasks',
      't1',
      { title: 'from Friday', updated_at: friday },
      friday,
      { entity: 'tasks', edit: { title: 'from Monday' } },
    );
    expect(useConflictLog.getState().conflicts).toHaveLength(0);
  });

  it('records nothing when the row is simply gone', async () => {
    // A deleted row is not a conflict: there is no competing version to offer.
    mockServerRows = [];
    await expect(
      updateIfNotStale<Row>('tasks', 'gone', { title: 'x' }, MONDAY, {
        entity: 'tasks',
        edit: { title: 'x' },
      }),
    ).rejects.toThrow(/PGRST116/);
    expect(useConflictLog.getState().conflicts).toHaveLength(0);
  });

  it('logs one conflict however many times the queue retries the same edit', async () => {
    // The op stays queued and is retried on the backoff schedule. Each retry
    // loses the same race, and without the dedupe the list fills with copies of
    // one event and the count on the chip becomes meaningless.
    for (let i = 0; i < 4; i++) {
      await updateIfNotStale<Row>(
        'tasks',
        't1',
        { title: 'from Monday', updated_at: MONDAY },
        MONDAY,
        { entity: 'tasks', edit: { title: 'from Monday' } },
      );
    }
    expect(useConflictLog.getState().conflicts).toHaveLength(1);
  });

  it('treats a second, later edit to the same record as its own conflict', async () => {
    const tuesday = '2026-09-15T09:00:00.000Z';
    for (const at of [MONDAY, tuesday]) {
      await updateIfNotStale<Row>('tasks', 't1', { title: `edit ${at}`, updated_at: at }, at, {
        entity: 'tasks',
        edit: { title: 'from Monday' },
      });
    }
    expect(useConflictLog.getState().conflicts).toHaveLength(2);
  });

  it('returns the server row even when recording throws', async () => {
    // A broken log must cost the audit trail, never the caller's correctness:
    // the server's answer is already right and the store has to adopt it.
    const noted = jest.spyOn(useConflictLog.getState(), 'note').mockImplementation(() => {
      throw new Error('storage is full');
    });
    // The warning is the intended behaviour here, so it is swallowed rather than
    // left to look like a failing test in the CI log.
    const warned = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const { row, applied } = await updateIfNotStale<Row>(
      'tasks',
      't1',
      { title: 'from Monday', updated_at: MONDAY },
      MONDAY,
      { entity: 'tasks', edit: { title: 'from Monday' } },
    );

    expect(applied).toBe(false);
    expect(row.title).toBe('from Thursday');
    expect(warned).toHaveBeenCalled();
    noted.mockRestore();
    warned.mockRestore();
  });
});
