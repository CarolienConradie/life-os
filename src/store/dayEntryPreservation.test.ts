jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {},
}));

import { morningService } from '@/services/morningService';
import { reflectionService } from '@/services/reflectionService';
import { cache, StorageKeys } from '@/services/storage';
import type { MorningEntry, Reflection } from '@/types';
import { todayISO } from '@/utils';

import { useAuthStore } from './authStore';
import { useMorningStore } from './morningStore';
import { useReflectionStore } from './reflectionStore';

/**
 * Regression cover for the field-wipe bug.
 *
 * `morning_entries` and `reflections` have no columns behind the morning /
 * evening state check-in, so their mappers return rows with those keys absent.
 * Both stores used to assign that stripped row straight into state and then
 * persist it — destroying the values in memory *and* in the AsyncStorage cache
 * that held the only surviving copy. These tests pin the overlay behaviour that
 * replaced it.
 */

/** What the server actually round-trips: only the mapped columns. */
function serverMorning(patch: Partial<MorningEntry> = {}): MorningEntry {
  return {
    id: 'server-morning-id',
    userId: 'user-1',
    date: todayISO(),
    gratitudeList: ['coffee'],
    affirmationsUsed: [],
    customAffirmations: [],
    dailyIntention: 'be present',
    createdAt: '2026-08-26T06:00:00.000Z',
    ...patch,
  };
}

function serverReflection(patch: Partial<Reflection> = {}): Reflection {
  return {
    id: 'server-reflection-id',
    userId: 'user-1',
    date: todayISO(),
    intentionLived: 'partly',
    wentWell: 'a walk',
    challenged: 'focus',
    learned: 'pace myself',
    createdAt: '2026-08-26T21:00:00.000Z',
    ...patch,
  };
}

beforeEach(() => {
  useMorningStore.setState({ entries: [], loaded: true });
  useReflectionStore.setState({ reflections: [], loaded: true });
  jest.spyOn(useAuthStore, 'getState').mockReturnValue({
    ...useAuthStore.getState(),
    profile: { id: 'user-1' },
  } as ReturnType<typeof useAuthStore.getState>);
  jest.spyOn(cache, 'set').mockResolvedValue(undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('morningStore.saveToday — state fields survive the server round-trip', () => {
  it('keeps mood / energy / sleepQuality / excitement that the server cannot store', async () => {
    jest.spyOn(morningService, 'upsert').mockResolvedValue(serverMorning());

    await useMorningStore.getState().saveToday({
      mood: 4,
      energy: 7,
      sleepQuality: 8,
      excitement: 6,
      morningNote: 'slept badly but hopeful',
      gratitudeList: ['coffee'],
      affirmationsUsed: [],
      customAffirmations: [],
      dailyIntention: 'be present',
      todayFocus: 'the audit',
    });

    const entry = useMorningStore.getState().entries[0]!;
    expect(entry.mood).toBe(4);
    expect(entry.energy).toBe(7);
    expect(entry.sleepQuality).toBe(8);
    expect(entry.excitement).toBe(6);
    expect(entry.morningNote).toBe('slept badly but hopeful');
    expect(entry.todayFocus).toBe('the audit');
  });

  it('adopts the server id and the columns the server does store', async () => {
    jest
      .spyOn(morningService, 'upsert')
      .mockResolvedValue(serverMorning({ dailyIntention: 'canonical' }));

    await useMorningStore.getState().saveToday({
      mood: 4,
      gratitudeList: ['coffee'],
      affirmationsUsed: [],
      customAffirmations: [],
      dailyIntention: 'be present',
    });

    const entry = useMorningStore.getState().entries[0]!;
    expect(entry.id).toBe('server-morning-id');
    expect(entry.dailyIntention).toBe('canonical');
  });

  it('persists the merged entry, not the stripped server row', async () => {
    const setCache = jest.spyOn(cache, 'set').mockResolvedValue(undefined);
    jest.spyOn(morningService, 'upsert').mockResolvedValue(serverMorning());

    await useMorningStore.getState().saveToday({
      mood: 4,
      energy: 7,
      gratitudeList: ['coffee'],
      affirmationsUsed: [],
      customAffirmations: [],
      dailyIntention: 'be present',
    });

    const lastWrite = setCache.mock.calls.filter(([key]) => key === StorageKeys.morning).at(-1);
    const persisted = (lastWrite?.[1] as MorningEntry[])[0]!;
    expect(persisted.mood).toBe(4);
    expect(persisted.energy).toBe(7);
  });
});

describe('reflectionStore.saveToday — state fields survive the server round-trip', () => {
  it('keeps mood / energy / gratitude / tomorrowNotes that the server cannot store', async () => {
    jest.spyOn(reflectionService, 'upsert').mockResolvedValue(serverReflection());

    await useReflectionStore.getState().saveToday({
      mood: 3,
      energy: 5,
      intentionLived: 'partly',
      wentWell: 'a walk',
      challenged: 'focus',
      learned: 'pace myself',
      gratitude: ['sunlight', 'quiet'],
      tomorrowNotes: 'start earlier',
    });

    const reflection = useReflectionStore.getState().reflections[0]!;
    expect(reflection.mood).toBe(3);
    expect(reflection.energy).toBe(5);
    expect(reflection.gratitude).toEqual(['sunlight', 'quiet']);
    expect(reflection.tomorrowNotes).toBe('start earlier');
    expect(reflection.id).toBe('server-reflection-id');
  });
});

describe('load reconciliation preserves client-only fields', () => {
  it('does not drop morning state when the remote copy of the same day arrives', async () => {
    const today = todayISO();
    useMorningStore.setState({
      entries: [
        {
          ...serverMorning({ id: 'local-id' }),
          mood: 4,
          energy: 7,
          sleepQuality: 8,
        },
      ],
      loaded: true,
    });
    jest.spyOn(morningService, 'list').mockResolvedValue([serverMorning()]);
    jest.spyOn(cache, 'get').mockResolvedValue(null);

    await useMorningStore.getState().load();

    const entry = useMorningStore.getState().entries.find((e) => e.date === today)!;
    // Server wins for its own columns…
    expect(entry.id).toBe('server-morning-id');
    // …and cannot un-set the ones it has no column for.
    expect(entry.mood).toBe(4);
    expect(entry.energy).toBe(7);
    expect(entry.sleepQuality).toBe(8);
  });
});
