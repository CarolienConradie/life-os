import { supabase } from './supabase';

/** Rows asked for at a time. The server may answer with fewer. */
const PAGE = 1000;

/**
 * Every row a user has in `table`, however many requests that takes.
 *
 * A list has to be whole, because of how it is read: the sync ledger takes a
 * row that was on the server and is missing from the list to be one deleted on
 * another device, and drops it here. A capped list therefore deleted the oldest
 * records from the device the moment there were more than the cap. PostgREST
 * caps every response (1,000 rows by default) whether or not the query does.
 *
 * `id` breaks ties, so rows sharing a date cannot fall between two pages.
 */
export async function listAll<Row>(
  table: string,
  userId: string,
  order: { column: string; ascending: boolean },
): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const { data, count, error } = await supabase
      .from(table)
      .select('*', { count: 'exact' })
      .eq('user_id', userId)
      .order(order.column, { ascending: order.ascending })
      .order('id')
      .range(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as Row[];
    rows.push(...page);
    if (page.length === 0 || rows.length >= (count ?? 0)) return rows;
  }
}
