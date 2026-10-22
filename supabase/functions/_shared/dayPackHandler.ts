// Request handling for the `day-pack` Edge Function: the next week of what's
// due, for a device that works offline from it (docs/day-pack.md).
//
// It decides nothing itself. The rows are read as the caller — their own
// token, so row-level security returns their rows and no one else's — mapped
// by the app's own mappers, and handed to the app's own reading of a day
// (src/features/today/dayPack.ts). A device holding the pack and the phone
// therefore cannot disagree about what is due.
//
// Kept free of Deno APIs so the app's Jest suite runs it
// (src/services/dayPackHandler.test.ts). Everything environmental comes in
// through `deps`.

import { buildDayPack, DAY_PACK_DAYS } from '../../../src/features/today/dayPack.ts';
import { mapDayContext, mapHabit, mapRoutine, mapTask } from '../../../src/services/mappers.ts';
import type { DayContextRow, HabitRow, RoutineRow, TaskRow } from '../../../src/types/database.ts';
import { addDays } from '../../../src/utils/date.ts';
import { dayIn, isTimeZone, onWallClock } from './wallClock.ts';

export interface DayPackDeps {
  supabaseUrl: string;
  supabaseAnonKey: string;
  fetch: typeof fetch;
  /** The moment the pack is for. Tests set it; the function uses the clock. */
  now?: () => Date;
  /** Waits before a retry. Tests skip the wait. */
  pause?: (ms: number) => Promise<void>;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** PostgREST refusing a token whose `iat` is ahead of its clock (PGRST303). */
async function issuedAtFuture(res: Response): Promise<boolean> {
  try {
    const body = (await res.clone().json()) as { code?: unknown; message?: unknown };
    return body.code === 'PGRST303' && String(body.message).includes('future');
  } catch {
    return false;
  }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    // Made for one person, from their rows, at one moment.
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

/** The signed-in user's id, or null. The token is checked by Supabase Auth
 *  rather than decoded here — a signature this code does not verify is not a
 *  signature. */
async function signedInUser(auth: string, deps: DayPackDeps): Promise<string | null> {
  try {
    const res = await deps.fetch(`${deps.supabaseUrl}/auth/v1/user`, {
      headers: { Authorization: auth, apikey: deps.supabaseAnonKey },
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: unknown };
    return typeof user.id === 'string' ? user.id : null;
  } catch {
    return null;
  }
}

export async function handleDayPack(req: Request, deps: DayPackDeps): Promise<Response> {
  if (req.method !== 'GET') return json(405, { error: 'GET only' });

  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ') || !deps.supabaseUrl || !deps.supabaseAnonKey) {
    return json(401, { error: 'sign in first' });
  }
  const userId = await signedInUser(auth, deps);
  if (!userId) return json(401, { error: 'sign in first' });

  // Which day it is, and which day a timestamp falls on, are the device's to
  // say: the server's clock is UTC. Required rather than guessed — a pack
  // read in the wrong zone files the small hours under the wrong day.
  const timeZone = new URL(req.url).searchParams.get('tz') ?? '';
  if (!isTimeZone(timeZone)) {
    return json(400, { error: 'tz must be an IANA time zone, e.g. ?tz=Africa/Johannesburg' });
  }

  const now = deps.now?.() ?? new Date();
  const today = dayIn(now, timeZone);
  const last = addDays(today, DAY_PACK_DAYS - 1);

  // The same rows the app loads (src/services/*Service.ts): every habit,
  // routine and task, since what one of them means for a day can rest on
  // another — a routine standing in for one since stopped, a repeat ticked
  // ahead. Day context only for the week.
  const get = (query: string) =>
    deps.fetch(`${deps.supabaseUrl}/rest/v1/${query}`, {
      headers: { Authorization: auth, apikey: deps.supabaseAnonKey },
    });
  const read = async <Row>(query: string): Promise<Row[]> => {
    let res = await get(query);
    // A device refreshes its token and fetches at once, and PostgREST reads
    // its clock to the second: the new token can be "issued at future" for a
    // moment. Auth has just accepted it, so that is all this can be. Once more,
    // a second later.
    if (res.status === 401 && (await issuedAtFuture(res))) {
      await (deps.pause ?? sleep)(1100);
      res = await get(query);
    }
    if (!res.ok) throw new Error(`${query.split('?')[0]}: ${res.status}`);
    // Instants read as the person's clock, before any rule sees them.
    return onWallClock((await res.json()) as Row[], timeZone);
  };
  const mine = `user_id=eq.${encodeURIComponent(userId)}`;

  let rows: [HabitRow[], RoutineRow[], TaskRow[], DayContextRow[]];
  try {
    rows = await Promise.all([
      read<HabitRow>(`habits?select=*&${mine}&order=created_at.asc`),
      read<RoutineRow>(`routines?select=*&${mine}&order=created_at.asc`),
      read<TaskRow>(`tasks?select=*&${mine}&order=created_at.desc`),
      read<DayContextRow>(
        `day_context?select=*&${mine}&date=gte.${today}&date=lte.${last}&order=created_at.asc`,
      ),
    ]);
  } catch (err) {
    return json(502, { error: err instanceof Error ? err.message : 'could not read your data' });
  }
  const [habits, routines, tasks, dayContext] = rows;

  return json(
    200,
    buildDayPack({
      habits: habits.map(mapHabit),
      routines: routines.map(mapRoutine),
      tasks: tasks.map(mapTask),
      dayContext: dayContext.map(mapDayContext),
      today,
      timeZone,
      generatedAt: now.toISOString(),
    }),
  );
}
