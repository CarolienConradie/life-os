/** A list the server hands over in pieces still arrives whole. */

const mockServer = { rows: [] as { id: string }[], cap: 1000, requests: 0 };
jest.mock('@/services/supabase', () => {
  const query = {
    select: () => query,
    eq: () => query,
    order: () => query,
    range: async (from: number, to: number) => {
      mockServer.requests += 1;
      const end = Math.min(to + 1, from + mockServer.cap);
      return {
        data: mockServer.rows.slice(from, end),
        count: mockServer.rows.length,
        error: null,
      };
    },
  };
  return { isSupabaseConfigured: true, supabase: { from: () => query } };
});

import { listAll } from './listAll';

const list = () => listAll<{ id: string }>('tasks', 'u', { column: 'created_at', ascending: true });

beforeEach(() => {
  mockServer.requests = 0;
  mockServer.cap = 1000;
});

it.each([
  ['nothing', 0, 1000, 1],
  ['one page', 40, 1000, 1],
  ['exactly a page', 1000, 1000, 1],
  ['more than the server returns at once', 2300, 1000, 3],
  ['a server with a lower cap than asked for', 1200, 500, 3],
])('%s', async (_name, total, cap, requests) => {
  mockServer.rows = Array.from({ length: total }, (_, i) => ({ id: String(i) }));
  mockServer.cap = cap;

  expect(await list()).toEqual(mockServer.rows);
  expect(mockServer.requests).toBe(requests);
});
