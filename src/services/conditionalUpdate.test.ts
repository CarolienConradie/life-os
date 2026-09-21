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

import { updateIfNotStale } from './conditionalUpdate';

const MONDAY = '2026-09-14T09:00:00.000Z';
const THURSDAY = '2026-09-17T09:00:00.000Z';

beforeEach(() => {
  mockServerRows = [{ id: 't1', title: 'from Thursday', updated_at: THURSDAY }];
});

describe('updateIfNotStale', () => {
  it('has a harness that actually writes, so the assertions below mean something', async () => {
    await updateIfNotStale<Row>('tasks', 't1', { title: 'later' }, '2026-09-30T00:00:00.000Z');
    expect(mockServerRows[0]?.title).toBe('later');
  });

  it('refuses an edit older than the row the server already has', async () => {
    const { row, applied } = await updateIfNotStale<Row>(
      'tasks',
      't1',
      { title: 'from Monday', updated_at: MONDAY },
      MONDAY,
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
    );
    expect(applied).toBe(true);
  });

  it('still reports a missing row the way the heal-by-create path expects', async () => {
    mockServerRows = [];
    await expect(updateIfNotStale<Row>('tasks', 'gone', { title: 'x' }, THURSDAY)).rejects.toThrow(
      /PGRST116/,
    );
  });
});
