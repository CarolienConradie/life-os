import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import ts from 'typescript';

import { handleDayPack } from '../../supabase/functions/_shared/dayPackHandler';
import {
  dayIn,
  isTimeZone,
  onWallClock,
  wallClock,
} from '../../supabase/functions/_shared/wallClock';

const ZA = 'Africa/Johannesburg';
const USER = 'user-1';
const TOKEN = 'Bearer user-token';
const URL_BASE = 'https://lifeos.example/functions/v1/day-pack';

describe('wallClock', () => {
  it('reads an instant as the zone’s clock showed it', () => {
    // 23:30 UTC on the 21st is 01:30 on the 22nd in Johannesburg, and 19:30 on
    // the 21st in New York (still on daylight time in October).
    const instant = new Date('2026-10-21T23:30:00.250Z');
    expect(wallClock(instant, ZA)).toBe('2026-10-22T01:30:00.250');
    expect(wallClock(instant, 'America/New_York')).toBe('2026-10-21T19:30:00.250');
    expect(wallClock(instant, 'UTC')).toBe('2026-10-21T23:30:00.250');
    expect(dayIn(instant, ZA)).toBe('2026-10-22');
  });

  it('knows a zone from a typo', () => {
    expect(isTimeZone(ZA)).toBe(true);
    expect(isTimeZone('UTC')).toBe(true);
    expect(isTimeZone('Mars/Olympus_Mons')).toBe(false);
    expect(isTimeZone('')).toBe(false);
  });

  it('rewrites every instant in a row, however deep, and nothing else', () => {
    const row = {
      created_at: '2026-10-21T23:30:00.123456+00:00',
      due_date: '2026-10-22',
      due_time: '06:30',
      title: 'Due 2026-10-21T23:30:00Z, says the title',
      completed: true,
      count: 3,
      nothing: null,
      completion_log: [{ date: '2026-10-21', completedAt: '2026-10-21T22:30:00.000Z' }],
      overrides: { '2026-10-23': { dueTime: '18:00' } },
    };
    expect(onWallClock(row, ZA)).toEqual({
      ...row,
      created_at: '2026-10-22T01:30:00.123',
      completion_log: [{ date: '2026-10-21', completedAt: '2026-10-22T00:30:00.000' }],
    });
  });

  it('gives a string JavaScript reads as that local time, on the right day', () => {
    const local = new Date(onWallClock('2026-10-21T22:30:00Z', ZA));
    expect([local.getDate(), local.getHours(), local.getMinutes()]).toEqual([22, 0, 30]);
  });
});

/** A database row of each kind, as PostgREST returns them. */
const habitRow = (patch: object = {}) => ({
  id: 'h1',
  user_id: USER,
  name: 'Drink water',
  icon: 'water-outline',
  color: '#3B82F6',
  category: 'health',
  cadence: 'daily',
  target_per_period: 1,
  completed_dates: [],
  reminder_enabled: false,
  archived: false,
  created_at: '2026-09-01T08:00:00+00:00',
  updated_at: '2026-09-01T08:00:00+00:00',
  ...patch,
});

const taskRow = (patch: object = {}) => ({
  id: 't1',
  user_id: USER,
  title: 'Buy bread',
  category: 'personal',
  priority: 'medium',
  recurrence: 'none',
  due_date: '2026-10-22',
  completed: false,
  completed_at: null,
  created_at: '2026-10-01T08:00:00+00:00',
  updated_at: '2026-10-01T08:00:00+00:00',
  ...patch,
});

interface Tables {
  habits?: object[];
  routines?: object[];
  tasks?: object[];
  day_context?: object[];
}

/** Supabase as the function sees it: Auth knows one token, and each table
 *  answers with the rows given. Every request is kept for inspection. */
function supabase(tables: Tables = {}, opts: { failing?: string } = {}) {
  const requests: { url: string; headers: Record<string, string> }[] = [];
  const fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    requests.push({ url, headers });
    if (url.endsWith('/auth/v1/user')) {
      return headers.Authorization === TOKEN
        ? new Response(JSON.stringify({ id: USER }), { status: 200 })
        : new Response('{}', { status: 401 });
    }
    const table = url.split('/rest/v1/')[1]!.split('?')[0]! as keyof Tables;
    if (table === opts.failing) return new Response('{}', { status: 503 });
    return new Response(JSON.stringify(tables[table] ?? []), { status: 200 });
  });
  return {
    requests,
    deps: {
      supabaseUrl: 'https://project.supabase.co',
      supabaseAnonKey: 'anon-key',
      fetch: fetch as unknown as typeof globalThis.fetch,
      // 06:00 on Thursday 22 October in Johannesburg.
      now: () => new Date('2026-10-22T04:00:00Z'),
    },
  };
}

const get = (query = `?tz=${ZA}`, auth: string | null = TOKEN, method = 'GET') =>
  new Request(`${URL_BASE}${query}`, {
    method,
    headers: auth ? { Authorization: auth } : {},
  });

describe('handleDayPack', () => {
  it('answers GET only', async () => {
    const res = await handleDayPack(get(undefined, TOKEN, 'POST'), supabase().deps);
    expect(res.status).toBe(405);
  });

  it('refuses anyone Supabase Auth does not know', async () => {
    const { deps, requests } = supabase();
    expect((await handleDayPack(get(undefined, null), deps)).status).toBe(401);
    expect((await handleDayPack(get(undefined, 'Bearer someone-else'), deps)).status).toBe(401);
    // Nothing was read for them.
    expect(requests.some((r) => r.url.includes('/rest/v1/'))).toBe(false);
  });

  it('asks for the zone rather than guessing it', async () => {
    const { deps } = supabase();
    const missing = await handleDayPack(get(''), deps);
    expect(missing.status).toBe(400);
    expect(await missing.json()).toEqual({ error: expect.stringContaining('IANA') });
    expect((await handleDayPack(get('?tz=Nowhere/Special'), deps)).status).toBe(400);
  });

  it('reads the rows as the caller, so row-level security has the last word', async () => {
    const { deps, requests } = supabase();
    const res = await handleDayPack(get(), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const reads = requests.filter((r) => r.url.includes('/rest/v1/'));
    expect(reads.map((r) => r.url.split('/rest/v1/')[1]!.split('?')[0])).toEqual([
      'habits',
      'routines',
      'tasks',
      'day_context',
    ]);
    for (const r of reads) {
      expect(r.headers.Authorization).toBe(TOKEN);
      expect(r.headers.apikey).toBe('anon-key');
      expect(r.url).toContain(`user_id=eq.${USER}`);
    }
    expect(reads[3]!.url).toContain('date=gte.2026-10-22&date=lte.2026-10-28');
  });

  it('tries again, once, when a token fresh from a refresh is a moment ahead of PostgREST', async () => {
    const { deps, requests } = supabase({ habits: [habitRow()] });
    const real = deps.fetch;
    let refused = 0;
    deps.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/rest/v1/habits') && refused === 0) {
        refused += 1;
        requests.push({ url: String(input), headers: {} });
        return new Response(JSON.stringify({ code: 'PGRST303', message: 'JWT issued at future' }), {
          status: 401,
        });
      }
      return real(input, init);
    }) as typeof fetch;
    const pause = jest.fn(async () => {});
    const res = await handleDayPack(get(), { ...deps, pause });
    expect(res.status).toBe(200);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(requests.filter((r) => r.url.includes('/rest/v1/habits'))).toHaveLength(2);
    expect((await res.json()).habits).toHaveProperty('h1');
  });

  it('does not retry any other refusal', async () => {
    const { deps } = supabase();
    deps.fetch = (async (input: RequestInfo | URL) =>
      String(input).endsWith('/auth/v1/user')
        ? new Response(JSON.stringify({ id: USER }), { status: 200 })
        : new Response(JSON.stringify({ code: '42501', message: 'permission denied' }), {
            status: 401,
          })) as typeof fetch;
    const pause = jest.fn(async () => {});
    const res = await handleDayPack(get(), { ...deps, pause });
    expect(res.status).toBe(502);
    expect(pause).not.toHaveBeenCalled();
  });

  it('says so when the data cannot be read', async () => {
    const res = await handleDayPack(get(), supabase({}, { failing: 'tasks' }).deps);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'tasks: 503' });
  });

  it('builds the pack from the rows, in the caller’s zone', async () => {
    const { deps } = supabase({
      habits: [habitRow({ completed_dates: ['2026-10-22'], reminder_time: '08:00' })],
      routines: [
        {
          id: 'r1',
          user_id: USER,
          name: 'Morning',
          type: 'morning',
          days: [],
          steps: [{ id: 's1', title: 'Glass of water', habit: { id: 'h1' } }],
          completed_step_ids: [],
          active: true,
          created_at: '2026-09-01T08:00:00+00:00',
          updated_at: '2026-09-01T08:00:00+00:00',
        },
      ],
      // Ticked at 00:30 on the 22nd in Johannesburg — 22:30 UTC on the 21st.
      tasks: [taskRow({ completed: true, completed_at: '2026-10-21T22:30:00+00:00' })],
      day_context: [
        {
          id: 'c1',
          user_id: USER,
          date: '2026-10-24',
          kind: 'travel',
          note: 'Cape Town',
          created_at: '2026-10-20T08:00:00+00:00',
          updated_at: '2026-10-20T08:00:00+00:00',
        },
      ],
    });
    const pack = await (await handleDayPack(get(), deps)).json();
    expect(pack).toMatchObject({
      version: 1,
      generatedAt: '2026-10-22T04:00:00.000Z',
      timeZone: ZA,
      today: '2026-10-22',
      habits: { h1: { name: 'Drink water', icon: 'water-outline', color: '#3B82F6' } },
      routines: {
        r1: {
          name: 'Morning',
          steps: [{ id: 's1', title: 'Glass of water', habit: { id: 'h1' } }],
        },
      },
    });
    expect(pack.days).toHaveLength(7);
    expect(pack.days[0].items).toEqual([
      { kind: 'routine', id: 'r1', time: '07:00', status: 'notStarted', steps: ['s1'] },
      { kind: 'habit', id: 'h1', time: '08:00', status: 'done', count: 1, target: 1 },
      // Done today, as the phone in Johannesburg files it.
      {
        kind: 'task',
        id: 't1',
        title: 'Buy bread',
        occurrence: '2026-10-22',
        done: true,
        priority: 'medium',
      },
    ]);
    expect(pack.days[2].context).toEqual([{ kind: 'travel', note: 'Cape Town' }]);
  });

  it('reads “today” on the caller’s clock, not the server’s', async () => {
    const { deps } = supabase();
    // 22:30 UTC on the 21st: already the 22nd in Johannesburg.
    deps.now = () => new Date('2026-10-21T22:30:00Z');
    const za = await (await handleDayPack(get(), deps)).json();
    const utc = await (await handleDayPack(get('?tz=UTC'), deps)).json();
    expect(za.today).toBe('2026-10-22');
    expect(utc.today).toBe('2026-10-21');
  });
});

/**
 * The function runs the app's own files under Deno, which resolves an import
 * only as written: a relative path with its extension, or an `@/` path through
 * supabase/functions/day-pack/deno.json. `./date` — fine for Metro and Jest —
 * is a missing module there, and the deploy fails or the function won't boot.
 * This walks everything the function loads and holds each import to Deno's
 * rule, so a change to a shared util that would break the device's pack fails
 * here rather than on the device.
 */
describe('day-pack imports', () => {
  const root = resolve(__dirname, '../..');
  const fnDir = join(root, 'supabase/functions/day-pack');
  const importMap = JSON.parse(readFileSync(join(fnDir, 'deno.json'), 'utf8')).imports as Record<
    string,
    string
  >;

  /** Where Deno would look for `spec`, imported from `from`, or null for a
   *  package — which the function has no way to load. */
  function denoResolve(spec: string, from: string): string | null {
    if (spec.startsWith('./') || spec.startsWith('../')) return resolve(dirname(from), spec);
    const exact = importMap[spec];
    if (exact) return resolve(fnDir, exact);
    const prefix = Object.keys(importMap)
      .filter((k) => k.endsWith('/') && spec.startsWith(k))
      .sort((a, b) => b.length - a.length)[0];
    return prefix ? resolve(fnDir, importMap[prefix]! + spec.slice(prefix.length)) : null;
  }

  function closure(): { files: string[]; problems: string[] } {
    const seen = new Set<string>();
    const problems: string[] = [];
    const queue = [join(fnDir, 'index.ts')];
    while (queue.length > 0) {
      const file = queue.pop()!;
      if (seen.has(file)) continue;
      seen.add(file);
      const { importedFiles } = ts.preProcessFile(readFileSync(file, 'utf8'), true, true);
      for (const { fileName: spec } of importedFiles) {
        const target = denoResolve(spec, file);
        const where = `${file.slice(root.length + 1)} imports '${spec}'`;
        if (!target) problems.push(`${where}: a package, which Deno can't load here`);
        else if (!existsSync(target) || !/\.tsx?$/.test(target)) {
          problems.push(`${where}: no such file for Deno — write the path with its .ts`);
        } else queue.push(target);
      }
    }
    return { files: [...seen].map((f) => f.slice(root.length + 1)).sort(), problems };
  }

  it('resolves every import the function loads, as Deno will', () => {
    expect(closure().problems).toEqual([]);
  });

  it('runs the app’s own reading of the day, not a copy', () => {
    expect(closure().files).toEqual(
      expect.arrayContaining([
        'src/features/today/agenda.ts',
        'src/features/today/dayPack.ts',
        'src/services/mappers.ts',
        'src/utils/habitDay.ts',
        'src/utils/routineDay.ts',
        'src/utils/schedule.ts',
        'src/utils/taskDay.ts',
      ]),
    );
  });
});
