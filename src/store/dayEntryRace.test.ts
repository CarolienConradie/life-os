import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Guarantee 4 of docs/sync.md for the entries keyed by day: the later edit
 * wins, whichever device it came from and whenever it arrives.
 *
 * Supabase is faked at the client, so the services' own conditions are part of
 * what is tested. `mockTables` is the server; writing to it directly is the
 * other device.
 */

const mockUid = '11111111-1111-4111-8111-111111111111';
type Row = Record<string, unknown>;
const mockTables: Record<string, Row[]> = {};
let mockOffline = false;

jest.mock('@/services/supabase', () => {
  const from = (table: string) => {
    const rows = () => (mockTables[table] ??= []);
    const filters: ((r: Row) => boolean)[] = [];
    let run = (): Row[] => rows().filter((r) => filters.every((f) => f(r)));
    const answer = async () =>
      mockOffline
        ? { data: null, error: { message: 'Failed to fetch' } }
        : { data: run().map((r) => ({ ...r })), error: null };
    const one = async () => {
      const { data, error } = await answer();
      return { data: data?.[0] ?? null, error };
    };
    const q = {
      select: () => q,
      order: () => q,
      range: () => q,
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      match: (key: Row) => (filters.push((r) => Object.keys(key).every((c) => r[c] === key[c])), q),
      lt: (c: string, v: string) => (filters.push((r) => String(r[c]) < v), q),
      lte: (c: string, v: string) => (filters.push((r) => String(r[c]) <= v), q),
      update: (patch: Row) => {
        const hit = run;
        run = () => hit().map((r) => Object.assign(r, patch));
        return q;
      },
      upsert: (row: Row, opts: { onConflict: string; ignoreDuplicates?: boolean }) => {
        run = () => {
          const cols = opts.onConflict.split(',');
          const there = rows().find((r) => cols.every((c) => r[c] === row[c]));
          if (there) return opts.ignoreDuplicates ? [] : [Object.assign(there, row)];
          const made = { id: `server-${rows().length}`, ...row };
          rows().push(made);
          return [made];
        };
        return q;
      },
      single: one,
      maybeSingle: one,
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => answer().then(ok, no),
    };
    return q;
  };
  return { isSupabaseConfigured: true, supabase: { from } };
});
jest.mock('@/services/sentry', () => ({ captureException: jest.fn() }));
jest.mock('@/services/realtimeSync', () => ({ startRealtime: jest.fn(), stopRealtime: jest.fn() }));
jest.mock('./authStore', () => ({
  useAuthStore: { getState: () => ({ session: { user: { id: mockUid } }, profile: null }) },
}));

import { restorePatch, useConflictLog } from '@/services/conflictLog';
import { flush } from '@/services/syncEngine';
import { useSyncQueue } from '@/services/syncQueue';

import { useDailyStateStore } from './dailyStateStore';
import { useMorningStore } from './morningStore';
import { useReflectionStore } from './reflectionStore';

const DAY = '2026-12-20';
const LATER = '2099-01-01T09:00:00.000Z';
const EARLIER = '2020-01-01T09:00:00.000Z';

const kinds = [
  {
    entity: 'morning',
    table: 'morning_entries',
    key: DAY,
    columns: { user_id: mockUid, date: DAY },
    column: 'daily_intention',
    theirs: 'be patient',
    mine: 'be brave',
    lost: { dailyIntention: 'be brave' },
    save: () =>
      useMorningStore.getState().saveToday(
        {
          gratitudeList: [],
          affirmationsUsed: [],
          customAffirmations: [],
          dailyIntention: 'be brave',
        },
        DAY,
      ),
    here: () => useMorningStore.getState().entries[0]?.dailyIntention,
    load: () => useMorningStore.getState().load(),
    restore: (lost: object) => useMorningStore.getState().restore(lost),
  },
  {
    entity: 'reflection',
    table: 'reflections',
    key: DAY,
    columns: { user_id: mockUid, date: DAY },
    column: 'went_well',
    theirs: 'a long lunch',
    mine: 'a walk',
    lost: { wentWell: 'a walk' },
    save: () => useReflectionStore.getState().saveToday({ wentWell: 'a walk' }, DAY),
    here: () => useReflectionStore.getState().reflections[0]?.wentWell,
    load: () => useReflectionStore.getState().load(),
    restore: (lost: object) => useReflectionStore.getState().restore(lost),
  },
  {
    entity: 'dailyState',
    table: 'daily_state_checkins',
    key: `${DAY}#evening`,
    columns: { user_id: mockUid, event_date: DAY, slot: 'evening' },
    column: 'mood',
    theirs: 7,
    mine: 3,
    lost: { mood: 3 },
    save: () => useDailyStateStore.getState().save('evening', { mood: 3 }, DAY),
    here: () => useDailyStateStore.getState().entries[0]?.mood,
    load: () => useDailyStateStore.getState().load(),
    restore: (lost: object) => useDailyStateStore.getState().restore(lost),
  },
] as const;

beforeEach(async () => {
  await AsyncStorage.clear();
  for (const t of Object.keys(mockTables)) delete mockTables[t];
  mockOffline = false;
  useConflictLog.setState({ conflicts: [], hydrated: true });
  useSyncQueue.setState({ ops: [], retired: [], sending: new Set(), hydrated: true });
  useMorningStore.setState({ entries: [], loaded: true });
  useReflectionStore.setState({ reflections: [], loaded: true });
  useDailyStateStore.setState({ entries: [], loaded: true });
});

describe.each(kinds)('$entity', (kind) => {
  const server = () => mockTables[kind.table]!;
  const onServer = () => server().map((r) => r[kind.column]);
  const theySaved = (at: string) => {
    mockTables[kind.table] = [
      { id: 'server-row', ...kind.columns, [kind.column]: kind.theirs, updated_at: at },
    ];
  };
  const conflicts = () => useConflictLog.getState().conflicts;

  it('is saved with the time it was written', async () => {
    const before = new Date().toISOString();
    await kind.save();
    expect(onServer()).toEqual([kind.mine]);
    expect(String(server()[0]!.updated_at) >= before).toBe(true);
  });

  it('replaces an older one', async () => {
    theySaved(EARLIER);
    await kind.save();
    expect(onServer()).toEqual([kind.mine]);
    expect(conflicts()).toEqual([]);
  });

  it('written offline, does not replace a newer one when it syncs', async () => {
    mockOffline = true;
    await kind.save();
    mockOffline = false;
    theySaved(LATER);
    await flush(mockUid, true);

    expect(onServer()).toEqual([kind.theirs]);
    expect(conflicts()).toMatchObject([
      { entity: kind.entity, recordId: kind.key, losingPatch: kind.lost, winningUpdatedAt: LATER },
    ]);
    // Only the notice of the conflict may still be waiting.
    expect(useSyncQueue.getState().ops.filter((o) => o.entity === kind.entity)).toEqual([]);

    await kind.load();
    expect(kind.here()).toBe(kind.theirs);
  });

  it('is not a conflict with itself when the first answer was lost', async () => {
    mockOffline = true;
    await kind.save();
    mockOffline = false;
    const again = useSyncQueue.getState().ops;
    await flush(mockUid, true);
    const at = server()[0]!.updated_at;
    useSyncQueue.setState({ ops: again });
    await flush(mockUid, true);

    expect(onServer()).toEqual([kind.mine]);
    expect(server()[0]!.updated_at).toBe(at);
    expect(conflicts()).toEqual([]);
  });

  it('can be put back, and then stands on the server', async () => {
    mockOffline = true;
    await kind.save();
    mockOffline = false;
    theySaved(new Date(Date.now() + 1).toISOString());
    await flush(mockUid, true);
    await kind.load();
    expect(kind.here()).toBe(kind.theirs);
    const lost = conflicts()[0]!;
    await new Promise((resolve) => setTimeout(resolve, 5));

    // As it comes back from storage, on this device or the other one.
    await kind.restore(JSON.parse(JSON.stringify(restorePatch(lost))));

    expect(kind.here()).toBe(kind.mine);
    expect(server()).toMatchObject([
      { id: 'server-row', [kind.column]: kind.mine, recorded_at: lost.losingEditedAt },
    ]);
    expect(conflicts()).toHaveLength(1);
  });
});

it('puts back a day this device has not loaded', async () => {
  mockTables.reflections = [
    { id: 'r', user_id: mockUid, date: DAY, went_well: 'a long lunch', updated_at: EARLIER },
  ];
  await useReflectionStore.getState().restore({ userId: mockUid, date: DAY, wentWell: 'a walk' });
  expect(mockTables.reflections).toMatchObject([{ id: 'r', went_well: 'a walk' }]);
});

it('puts back an answer that was left empty as empty', async () => {
  mockOffline = true;
  await useReflectionStore.getState().saveToday({ wentWell: 'a walk' }, DAY);
  mockOffline = false;
  mockTables.reflections = [
    { id: 'r', user_id: mockUid, date: DAY, note: 'theirs', updated_at: LATER },
  ];
  await flush(mockUid, true);
  const [lost] = JSON.parse(JSON.stringify(useConflictLog.getState().conflicts));
  expect(lost.losingPatch).toMatchObject({ wentWell: 'a walk', note: null });
});

it.each([
  {
    kind: 'reflection',
    table: 'reflections',
    columns: { date: DAY },
    save: (note: string) =>
      useReflectionStore.getState().saveToday({ wentWell: 'a walk', note }, DAY),
    here: () => useReflectionStore.getState().reflections[0]!,
    load: () => useReflectionStore.getState().load(),
  },
  {
    kind: 'check-in',
    table: 'daily_state_checkins',
    columns: { event_date: DAY, slot: 'evening' },
    save: (note: string) => useDailyStateStore.getState().save('evening', { mood: 3, note }, DAY),
    here: () => useDailyStateStore.getState().entries[0]!,
    load: () => useDailyStateStore.getState().load(),
  },
])('a note cleared on another device is cleared here: $kind', async (k) => {
  await k.save('call mum');
  expect(k.here().note).toBe('call mum');
  Object.assign(mockTables[k.table]![0]!, { note: null, updated_at: LATER });
  await k.load();
  expect(k.here().note).toBeFalsy();
});
