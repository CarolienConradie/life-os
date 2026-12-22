jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {},
}));

import { morningService } from '@/services/morningService';
import { reflectionService } from '@/services/reflectionService';
import { ritualSkipService } from '@/services/ritualSkipService';
import { cache } from '@/services/storage';
import { __resetSyncLedger } from '@/services/syncLedger';
import { useSyncQueue } from '@/services/syncQueue';
import type { MorningEntry } from '@/types';
import { addDays, localDayOf, todayISO } from '@/utils';

import { useAuthStore } from './authStore';
import { useMorningStore } from './morningStore';
import { useReflectionStore } from './reflectionStore';
import { useRitualSkipStore } from './ritualSkipStore';

const TODAY = todayISO();

function serverMorning(patch: Partial<MorningEntry> = {}): MorningEntry {
  return {
    id: 'server-morning',
    userId: 'user-1',
    date: TODAY,
    gratitudeList: [],
    affirmationsUsed: [],
    customAffirmations: [],
    dailyIntention: '',
    createdAt: '2026-08-26T06:00:00.000Z',
    ...patch,
  };
}

beforeEach(() => {
  // Each test is its own device: what an earlier one sent is not known here.
  __resetSyncLedger();
  useMorningStore.setState({ entries: [], loaded: true });
  useReflectionStore.setState({ reflections: [], loaded: true });
  useRitualSkipStore.setState({ skips: {}, loaded: true });
  jest.spyOn(useAuthStore, 'getState').mockReturnValue({
    ...useAuthStore.getState(),
    profile: { id: 'user-1' },
  } as ReturnType<typeof useAuthStore.getState>);
  jest.spyOn(cache, 'set').mockResolvedValue(undefined);
  jest.spyOn(cache, 'get').mockResolvedValue(null);
});

afterEach(() => jest.restoreAllMocks());

describe('ritual provenance', () => {
  it('records when a morning entry was written, separately from the day it is about', async () => {
    jest.spyOn(morningService, 'upsert').mockImplementation(async (e) => e);

    // A catch-up entry: yesterday's morning, written now.
    await useMorningStore.getState().saveToday(
      {
        gratitudeList: [],
        affirmationsUsed: [],
        customAffirmations: [],
        dailyIntention: 'be here',
      },
      addDays(TODAY, -1),
    );

    const entry = useMorningStore.getState().entries[0]!;
    expect(entry.date).toBe(addDays(TODAY, -1));
    expect(localDayOf(entry.recordedAt!)).toBe(TODAY);
    expect(entry.timezone).toBeTruthy();
  });

  it('records provenance on a reflection too', async () => {
    jest.spyOn(reflectionService, 'upsert').mockImplementation(async (r) => r);

    await useReflectionStore.getState().saveToday({ wentWell: 'a walk' }, addDays(TODAY, -1));

    const reflection = useReflectionStore.getState().reflections[0]!;
    expect(reflection.date).toBe(addDays(TODAY, -1));
    expect(localDayOf(reflection.recordedAt!)).toBe(TODAY);
  });

  it('stamps updatedAt so the row can take part in last-write-wins', async () => {
    jest.spyOn(morningService, 'upsert').mockImplementation(async (e) => e);

    await useMorningStore.getState().saveToday({
      gratitudeList: [],
      affirmationsUsed: [],
      customAffirmations: [],
      dailyIntention: '',
    });

    expect(useMorningStore.getState().entries[0]!.updatedAt).toBeTruthy();
  });
});

describe('ritual load reconciliation is now LWW, not remote-wins', () => {
  it('keeps a fresher local entry over a stale server copy', async () => {
    // Previously `mergeByDate` let the server win unconditionally, so an edit
    // made offline could be overwritten by the copy it was about to replace.
    useMorningStore.setState({
      entries: [
        serverMorning({
          id: 'local',
          dailyIntention: 'fresh',
          updatedAt: '2026-08-26T20:00:00.000Z',
        }),
      ],
      loaded: true,
    });
    jest
      .spyOn(morningService, 'list')
      .mockResolvedValue([
        serverMorning({ dailyIntention: 'stale', updatedAt: '2026-08-26T07:00:00.000Z' }),
      ]);

    await useMorningStore.getState().load();

    expect(useMorningStore.getState().entries[0]!.dailyIntention).toBe('fresh');
  });

  it('takes the server copy when it is newer', async () => {
    useMorningStore.setState({
      entries: [
        serverMorning({
          id: 'local',
          dailyIntention: 'old',
          updatedAt: '2026-08-26T07:00:00.000Z',
        }),
      ],
      loaded: true,
    });
    jest
      .spyOn(morningService, 'list')
      .mockResolvedValue([
        serverMorning({ dailyIntention: 'newer', updatedAt: '2026-08-26T20:00:00.000Z' }),
      ]);

    await useMorningStore.getState().load();

    expect(useMorningStore.getState().entries[0]!.dailyIntention).toBe('newer');
  });

  it('still does not clobber client-only fields the server has no column for', async () => {
    // The Phase 0 guarantee has to survive the switch to natural-key LWW.
    useMorningStore.setState({
      entries: [serverMorning({ id: 'local', mood: 4, updatedAt: '2026-08-26T06:00:00.000Z' })],
      loaded: true,
    });
    jest
      .spyOn(morningService, 'list')
      .mockResolvedValue([serverMorning({ updatedAt: '2026-08-26T20:00:00.000Z' })]);

    await useMorningStore.getState().load();

    expect(useMorningStore.getState().entries[0]!.mood).toBe(4);
  });

  it('keeps a local-only day the server has not seen', async () => {
    useMorningStore.setState({
      entries: [serverMorning({ id: 'local', date: addDays(TODAY, -1) })],
      loaded: true,
    });
    jest.spyOn(morningService, 'list').mockResolvedValue([serverMorning()]);

    await useMorningStore.getState().load();

    expect(useMorningStore.getState().entries).toHaveLength(2);
  });
});

describe('ritual skips sync — the missingness log', () => {
  it('pushes a skip to the server', async () => {
    const upsert = jest.spyOn(ritualSkipService, 'upsert').mockResolvedValue({
      id: 's',
      userId: 'user-1',
      date: TODAY,
      ritual: 'morning',
      createdAt: TODAY,
    });

    useRitualSkipStore.getState().skip('morning', TODAY);
    await Promise.resolve();
    await Promise.resolve();

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ date: TODAY, ritual: 'morning', userId: 'user-1' }),
    );
  });

  it('deletes by natural key on unskip — the client may never have the row id', async () => {
    const remove = jest.spyOn(ritualSkipService, 'remove').mockResolvedValue(undefined);
    useRitualSkipStore.setState({ skips: { [TODAY]: ['evening'] }, loaded: true });

    useRitualSkipStore.getState().unskip('evening', TODAY);
    await Promise.resolve();
    await Promise.resolve();

    expect(remove).toHaveBeenCalledWith('user-1', TODAY, 'evening');
  });

  it('queues the skip when the write fails, and keeps it locally', async () => {
    const enqueue = jest.fn();
    jest
      .spyOn(useSyncQueue, 'getState')
      .mockReturnValue({ ...useSyncQueue.getState(), enqueue } as ReturnType<
        typeof useSyncQueue.getState
      >);
    jest.spyOn(ritualSkipService, 'upsert').mockRejectedValue(new Error('offline'));

    useRitualSkipStore.getState().skip('morning', TODAY);
    await Promise.resolve();
    await Promise.resolve();

    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'ritualSkip', kind: 'upsert' }),
    );
    expect(useRitualSkipStore.getState().skips[TODAY]).toContain('morning');
  });

  it('unions remote skips into the local map on load', async () => {
    useRitualSkipStore.setState({ skips: { [TODAY]: ['morning'] }, loaded: true });
    jest.spyOn(ritualSkipService, 'list').mockResolvedValue([
      { id: 'r1', userId: 'user-1', date: TODAY, ritual: 'evening', createdAt: TODAY },
      { id: 'r2', userId: 'user-1', date: addDays(TODAY, -1), ritual: 'morning', createdAt: TODAY },
    ]);

    await useRitualSkipStore.getState().load();

    const skips = useRitualSkipStore.getState().skips;
    // The unsynced local skip survives alongside the remote ones.
    expect(skips[TODAY]!.sort()).toEqual(['evening', 'morning']);
    expect(skips[addDays(TODAY, -1)]).toEqual(['morning']);
  });
});
