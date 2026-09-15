import AsyncStorage from '@react-native-async-storage/async-storage';

import type { DayContext, MoodCheckIn } from '@/types';

/**
 * Mood check-ins and day context are id-keyed like tasks, so they need the same
 * two protections tasks have: deletes that survive a round trip (the ledger),
 * and records the server never received being pushed again on load.
 */

jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: true, supabase: {} }));
jest.mock('@/services/sentry', () => ({ captureException: jest.fn() }));
jest.mock('./authStore', () => ({
  useAuthStore: {
    getState: () => ({ session: { user: { id: '11111111-1111-4111-8111-111111111111' } } }),
  },
}));

const mockMood = { list: jest.fn(), create: jest.fn(), remove: jest.fn() };
const mockContext = { list: jest.fn(), create: jest.fn(), update: jest.fn(), remove: jest.fn() };
jest.mock('@/services/moodService', () => ({
  moodService: {
    list: (...a: unknown[]) => mockMood.list(...a),
    create: (...a: unknown[]) => mockMood.create(...a),
    remove: (...a: unknown[]) => mockMood.remove(...a),
  },
}));
jest.mock('@/services/dayContextService', () => ({
  dayContextService: {
    list: (...a: unknown[]) => mockContext.list(...a),
    create: (...a: unknown[]) => mockContext.create(...a),
    update: (...a: unknown[]) => mockContext.update(...a),
    remove: (...a: unknown[]) => mockContext.remove(...a),
  },
}));

import { __resetSyncLedger, noteSynced } from '@/services/syncLedger';
import { useSyncQueue } from '@/services/syncQueue';

import { useDayContextStore } from './dayContextStore';
import { useMoodCheckInStore } from './moodCheckInStore';

const UID = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';
const OFFLINE = () => Promise.reject(new TypeError('Network request failed'));

const checkIn = {
  id: ID,
  userId: UID,
  timestamp: '2026-09-15T08:00:00.000Z',
  date: '2026-09-15',
  mood: 6,
  moodScale: 10,
  emotions: [],
} as unknown as MoodCheckIn;
const context = {
  id: ID,
  userId: UID,
  date: '2026-09-15',
  kind: 'ill',
  createdAt: '2026-09-15T08:00:00.000Z',
  updatedAt: '2026-09-15T08:00:00.000Z',
} as unknown as DayContext;

beforeEach(async () => {
  await AsyncStorage.clear();
  __resetSyncLedger();
  useSyncQueue.setState({ ops: [], retired: [], inFlightOpId: null, hydrated: true });
  for (const fn of [...Object.values(mockMood), ...Object.values(mockContext)]) fn.mockReset();
  useMoodCheckInStore.setState({ checkIns: [], loaded: false });
  useDayContextStore.setState({ items: [], loaded: false });
});

describe('mood check-ins', () => {
  const ids = () => useMoodCheckInStore.getState().checkIns.map((c) => c.id);

  it('a check-in deleted offline does not come back on the next pull', async () => {
    useMoodCheckInStore.setState({ checkIns: [checkIn] });
    mockMood.remove.mockImplementation(OFFLINE);
    await useMoodCheckInStore.getState().remove(ID);

    mockMood.list.mockResolvedValue([checkIn]); // the delete has not landed yet
    await useMoodCheckInStore.getState().load();

    expect(ids()).toEqual([]);
  });

  it('a check-in deleted on another device leaves this one too', async () => {
    useMoodCheckInStore.setState({ checkIns: [checkIn] });
    noteSynced('mood', [ID]); // this device saw it on the server before
    mockMood.list.mockResolvedValue([]);

    await useMoodCheckInStore.getState().load();

    expect(ids()).toEqual([]);
  });

  it('a check-in the server never received is sent again on load', async () => {
    useMoodCheckInStore.setState({ checkIns: [checkIn] });
    mockMood.list.mockResolvedValue([]);

    await useMoodCheckInStore.getState().load();

    expect(ids()).toEqual([ID]);
    expect(useSyncQueue.getState().ops).toMatchObject([
      { entity: 'mood', kind: 'create', recordId: ID },
    ]);
  });
});

describe('day context', () => {
  const ids = () => useDayContextStore.getState().items.map((i) => i.id);

  it('a marker deleted offline does not come back on the next pull', async () => {
    useDayContextStore.setState({ items: [context] });
    mockContext.remove.mockImplementation(OFFLINE);
    await useDayContextStore.getState().remove(ID);

    mockContext.list.mockResolvedValue([context]);
    await useDayContextStore.getState().load();

    expect(ids()).toEqual([]);
  });

  it('a marker deleted on another device leaves this one too', async () => {
    useDayContextStore.setState({ items: [context] });
    noteSynced('dayContext', [ID]);
    mockContext.list.mockResolvedValue([]);

    await useDayContextStore.getState().load();

    expect(ids()).toEqual([]);
  });

  it('a marker the server never received is sent again on load', async () => {
    useDayContextStore.setState({ items: [context] });
    mockContext.list.mockResolvedValue([]);

    await useDayContextStore.getState().load();

    expect(useSyncQueue.getState().ops).toMatchObject([
      { entity: 'dayContext', kind: 'create', recordId: ID },
    ]);
  });
});
