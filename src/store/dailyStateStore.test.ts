jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {},
}));

import { EVENING_STATE_VARIABLES, MORNING_STATE_VARIABLES } from '@/constants/dailyState';
import { dailyStateService } from '@/services/dailyStateService';
import { cache, StorageKeys } from '@/services/storage';
import { useSyncQueue } from '@/services/syncQueue';
import type { DailyStateCheckIn } from '@/types';
import { todayISO, yesterdayISO } from '@/utils';

import { useAuthStore } from './authStore';
import {
  answeredCount,
  selectStateFor,
  selectTodayEveningState,
  selectTodayMorningState,
  stateKey,
  useDailyStateStore,
} from './dailyStateStore';

function mk(patch: Partial<DailyStateCheckIn> = {}): DailyStateCheckIn {
  const now = '2026-08-26T07:00:00.000Z';
  return {
    id: 'server-id',
    userId: 'user-1',
    eventDate: todayISO(),
    slot: 'morning',
    recordedAt: now,
    source: 'manual',
    mood: null,
    energy: null,
    stress: null,
    anxiety: null,
    connection: null,
    motivation: null,
    sleepQuality: null,
    restedness: null,
    loneliness: null,
    lifeSatisfaction: null,
    selfEfficacy: null,
    selfTrust: null,
    agency: null,
    meaning: null,
    createdAt: now,
    updatedAt: now,
    ...patch,
  };
}

beforeEach(() => {
  useDailyStateStore.setState({ entries: [], loaded: true });
  jest.spyOn(useAuthStore, 'getState').mockReturnValue({
    ...useAuthStore.getState(),
    profile: { id: 'user-1' },
  } as ReturnType<typeof useAuthStore.getState>);
  jest.spyOn(cache, 'set').mockResolvedValue(undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('save — nothing is ever defaulted', () => {
  it('stores an unanswered measure as null, not a mid-scale number', async () => {
    jest.spyOn(dailyStateService, 'upsert').mockImplementation(async (e) => e);

    await useDailyStateStore.getState().save('morning', { mood: 7 });

    const entry = useDailyStateStore.getState().entries[0]!;
    expect(entry.mood).toBe(7);
    // The seven questions the morning ritual asks but that went unanswered.
    expect(entry.energy).toBeNull();
    expect(entry.sleepQuality).toBeNull();
    expect(entry.restedness).toBeNull();
    expect(entry.motivation).toBeNull();
  });

  it('clears a previous answer when a re-save omits it', async () => {
    // Re-opening a ritual and skipping a question means "no answer", not
    // "keep yesterday's number" — a silently inherited value would look like a
    // fresh report in the dataset.
    jest.spyOn(dailyStateService, 'upsert').mockImplementation(async (e) => e);

    await useDailyStateStore.getState().save('morning', { mood: 7, energy: 5 });
    await useDailyStateStore.getState().save('morning', { mood: 8 });

    const entry = useDailyStateStore.getState().entries[0]!;
    expect(entry.mood).toBe(8);
    expect(entry.energy).toBeNull();
  });

  it('accepts an explicit null as a deliberate clear', async () => {
    jest.spyOn(dailyStateService, 'upsert').mockImplementation(async (e) => e);

    await useDailyStateStore.getState().save('morning', { mood: null });

    expect(useDailyStateStore.getState().entries[0]!.mood).toBeNull();
  });
});

describe('save — time and provenance', () => {
  it('separates the day the state is about from the instant it was recorded', async () => {
    jest.spyOn(dailyStateService, 'upsert').mockImplementation(async (e) => e);

    // A retrospective entry: yesterday's evening, answered now.
    await useDailyStateStore.getState().save('evening', { mood: 5 }, yesterdayISO());

    const entry = useDailyStateStore.getState().entries[0]!;
    expect(entry.eventDate).toBe(yesterdayISO());
    expect(entry.recordedAt.slice(0, 10)).not.toBe(yesterdayISO());
    expect(entry.source).toBe('manual');
  });

  it('keeps one row per slot per day and both slots for the same day', async () => {
    jest.spyOn(dailyStateService, 'upsert').mockImplementation(async (e) => e);

    await useDailyStateStore.getState().save('morning', { mood: 6 });
    await useDailyStateStore.getState().save('evening', { mood: 4 });
    await useDailyStateStore.getState().save('morning', { mood: 7 });

    const entries = useDailyStateStore.getState().entries;
    expect(entries).toHaveLength(2);
    expect(selectTodayMorningState(useDailyStateStore.getState())!.mood).toBe(7);
    expect(selectTodayEveningState(useDailyStateStore.getState())!.mood).toBe(4);
  });

  it('preserves createdAt across a re-save so the first-answer time survives', async () => {
    jest.spyOn(dailyStateService, 'upsert').mockImplementation(async (e) => e);

    await useDailyStateStore.getState().save('morning', { mood: 6 });
    const first = useDailyStateStore.getState().entries[0]!.createdAt;
    await useDailyStateStore.getState().save('morning', { mood: 7 });

    expect(useDailyStateStore.getState().entries[0]!.createdAt).toBe(first);
  });
});

describe('save — sync', () => {
  it('adopts the server id on a successful upsert', async () => {
    jest.spyOn(dailyStateService, 'upsert').mockResolvedValue(mk({ id: 'server-id', mood: 7 }));

    await useDailyStateStore.getState().save('morning', { mood: 7 });

    expect(useDailyStateStore.getState().entries[0]!.id).toBe('server-id');
  });

  it('queues an upsert op when the write fails', async () => {
    const enqueue = jest.fn();
    jest
      .spyOn(useSyncQueue, 'getState')
      .mockReturnValue({ ...useSyncQueue.getState(), enqueue } as ReturnType<
        typeof useSyncQueue.getState
      >);
    jest.spyOn(dailyStateService, 'upsert').mockRejectedValue(new Error('offline'));

    await useDailyStateStore.getState().save('morning', { mood: 7 });

    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'dailyState', kind: 'upsert', userId: 'user-1' }),
    );
    // The local write still stands — a failed sync must never lose the answer.
    expect(useDailyStateStore.getState().entries[0]!.mood).toBe(7);
  });

  it('persists to the cache on save', async () => {
    const setCache = jest.spyOn(cache, 'set').mockResolvedValue(undefined);
    jest.spyOn(dailyStateService, 'upsert').mockImplementation(async (e) => e);

    await useDailyStateStore.getState().save('morning', { mood: 7 });

    const write = setCache.mock.calls.filter(([key]) => key === StorageKeys.dailyState).at(-1);
    expect((write?.[1] as DailyStateCheckIn[])[0]!.mood).toBe(7);
  });
});

describe('load — reconciliation on the natural key', () => {
  it('does not duplicate a slot whose local copy has a client id', async () => {
    // The bug an id-keyed merge would cause: the same morning appears twice,
    // once under the client id and once under the server's.
    useDailyStateStore.setState({
      entries: [mk({ id: 'state_local', mood: 6, updatedAt: '2026-08-26T07:00:00.000Z' })],
      loaded: true,
    });
    jest
      .spyOn(dailyStateService, 'list')
      .mockResolvedValue([mk({ id: 'server-id', mood: 6, updatedAt: '2026-08-26T07:05:00.000Z' })]);
    jest.spyOn(cache, 'get').mockResolvedValue(null);

    await useDailyStateStore.getState().load();

    const entries = useDailyStateStore.getState().entries;
    expect(entries).toHaveLength(1);
    expect(entries[0]!.id).toBe('server-id');
  });

  it('keeps a fresher local answer over a stale server copy', async () => {
    useDailyStateStore.setState({
      entries: [mk({ id: 'state_local', mood: 9, updatedAt: '2026-08-26T20:00:00.000Z' })],
      loaded: true,
    });
    jest
      .spyOn(dailyStateService, 'list')
      .mockResolvedValue([mk({ id: 'server-id', mood: 2, updatedAt: '2026-08-26T07:00:00.000Z' })]);
    jest.spyOn(cache, 'get').mockResolvedValue(null);

    await useDailyStateStore.getState().load();

    expect(useDailyStateStore.getState().entries[0]!.mood).toBe(9);
  });

  it('keeps a local-only day the server has not seen yet', async () => {
    useDailyStateStore.setState({
      entries: [mk({ id: 'state_local', eventDate: yesterdayISO(), mood: 5 })],
      loaded: true,
    });
    jest.spyOn(dailyStateService, 'list').mockResolvedValue([mk({ mood: 6 })]);
    jest.spyOn(cache, 'get').mockResolvedValue(null);

    await useDailyStateStore.getState().load();

    const entries = useDailyStateStore.getState().entries;
    expect(entries).toHaveLength(2);
    expect(selectStateFor(yesterdayISO(), 'morning')(useDailyStateStore.getState())!.mood).toBe(5);
  });

  it('orders reverse-chronologically: newest day first, evening before morning', async () => {
    useDailyStateStore.setState({ entries: [], loaded: true });
    jest
      .spyOn(dailyStateService, 'list')
      .mockResolvedValue([
        mk({ id: 'a', eventDate: yesterdayISO(), slot: 'evening' }),
        mk({ id: 'b', eventDate: todayISO(), slot: 'evening' }),
        mk({ id: 'c', eventDate: todayISO(), slot: 'morning' }),
      ]);
    jest.spyOn(cache, 'get').mockResolvedValue(null);

    await useDailyStateStore.getState().load();

    expect(useDailyStateStore.getState().entries.map((e) => e.id)).toEqual(['b', 'c', 'a']);
  });
});

describe('coverage', () => {
  it('counts only answered measures for the slot', () => {
    const entry = mk({ slot: 'evening', mood: 5, meaning: 8, agency: null });
    const measures = EVENING_STATE_VARIABLES.map((v) => v.id);

    expect(answeredCount(entry, measures)).toBe(2);
    expect(measures).toHaveLength(11);
    expect(MORNING_STATE_VARIABLES).toHaveLength(8);
  });
});

describe('stateKey', () => {
  it('distinguishes the two slots of the same day', () => {
    expect(stateKey({ eventDate: '2026-08-26', slot: 'morning' })).not.toBe(
      stateKey({ eventDate: '2026-08-26', slot: 'evening' }),
    );
  });
});
