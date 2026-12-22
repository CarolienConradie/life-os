import AsyncStorage from '@react-native-async-storage/async-storage';

import type { RitualSkip } from '@/types';

/** A skip undone on one device has to come off the others. */

const mockUid = '11111111-1111-4111-8111-111111111111';
jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: true, supabase: {} }));
jest.mock('./authStore', () => ({
  useAuthStore: { getState: () => ({ session: { user: { id: mockUid } }, profile: null }) },
}));
const mockSkips = { list: jest.fn(), upsert: jest.fn(), remove: jest.fn() };
jest.mock('@/services/ritualSkipService', () => ({
  ritualSkipService: {
    list: (...a: unknown[]) => mockSkips.list(...a),
    upsert: (...a: unknown[]) => mockSkips.upsert(...a),
    remove: (...a: unknown[]) => mockSkips.remove(...a),
  },
}));

import { __resetSyncLedger } from '@/services/syncLedger';
import { useSyncQueue } from '@/services/syncQueue';

import { useRitualSkipStore } from './ritualSkipStore';

const DAY = '2026-12-20';
const row = {
  id: 'x',
  userId: mockUid,
  date: DAY,
  ritual: 'morning',
  createdAt: DAY,
} as RitualSkip;
const store = () => useRitualSkipStore.getState();

beforeEach(async () => {
  await AsyncStorage.clear();
  __resetSyncLedger();
  for (const fn of Object.values(mockSkips)) fn.mockReset().mockResolvedValue(undefined);
  useSyncQueue.setState({ ops: [], retired: [], sending: new Set(), hydrated: true });
  useRitualSkipStore.setState({ skips: {}, loaded: false });
});

it('drops a skip the server had and no longer has', async () => {
  mockSkips.list.mockResolvedValue([row]);
  await store().load();
  expect(store().isSkipped('morning', DAY)).toBe(true);

  mockSkips.list.mockResolvedValue([]);
  await store().load();
  expect(store().isSkipped('morning', DAY)).toBe(false);
});

it('keeps a skip made here that has not reached the server', async () => {
  mockSkips.upsert.mockRejectedValue(new Error('Failed to fetch'));
  mockSkips.list.mockResolvedValue([]);
  store().skip('morning', DAY);

  await store().load();

  expect(store().isSkipped('morning', DAY)).toBe(true);
});

it('does not bring back a skip whose undo has not reached the server', async () => {
  mockSkips.list.mockResolvedValue([row]);
  await store().load();
  mockSkips.remove.mockRejectedValue(new Error('Failed to fetch'));
  store().unskip('morning', DAY);

  await store().load();

  expect(store().isSkipped('morning', DAY)).toBe(false);
});

it('shows a ritual skipped again elsewhere after being un-skipped here', async () => {
  mockSkips.list.mockResolvedValue([row]);
  await store().load();
  store().unskip('morning', DAY);
  await new Promise((resolve) => setTimeout(resolve, 0)); // the delete lands

  await store().load(); // skipped again on another device

  expect(store().isSkipped('morning', DAY)).toBe(true);
});
