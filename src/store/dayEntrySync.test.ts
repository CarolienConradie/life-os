import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Reflection } from '@/types';

jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: true, supabase: {} }));
jest.mock('@/services/sentry', () => ({ captureException: jest.fn() }));
jest.mock('@/services/realtimeSync', () => ({ startRealtime: jest.fn(), stopRealtime: jest.fn() }));
jest.mock('./authStore', () => ({
  useAuthStore: { getState: () => ({ session: { user: { id: 'user-1' } }, profile: null }) },
}));
const mockUpsert = jest.fn();
jest.mock('@/services/reflectionService', () => ({
  reflectionService: { list: jest.fn(), upsert: (...a: unknown[]) => mockUpsert(...a) },
}));

import { flush } from '@/services/syncEngine';
import { useSyncQueue } from '@/services/syncQueue';

import { useReflectionStore } from './reflectionStore';

const write = (wentWell: string) =>
  useReflectionStore
    .getState()
    .saveToday({ wentWell } as Parameters<
      ReturnType<typeof useReflectionStore.getState>['saveToday']
    >[0]);
const entries = () => useReflectionStore.getState().reflections;

beforeEach(async () => {
  await AsyncStorage.clear();
  mockUpsert.mockReset();
  useSyncQueue.setState({ ops: [], retired: [], sending: new Set(), hydrated: true });
  useReflectionStore.setState({ reflections: [], loaded: true });
});

it('takes the id the server gave the day', async () => {
  mockUpsert.mockImplementation((entry: Reflection) =>
    Promise.resolve({ ...entry, id: 'server-id' }),
  );
  await write('a walk');
  expect(entries()).toMatchObject([{ id: 'server-id', wentWell: 'a walk' }]);
});

it('sends saves of one day in the order they were made', async () => {
  const answers: (() => void)[] = [];
  mockUpsert.mockImplementation(
    (entry: Reflection) => new Promise((resolve) => answers.push(() => resolve({ ...entry }))),
  );
  const first = write('a walk');
  const second = write('a walk, and a long lunch');
  // Two on the wire at once can arrive in either order, and the last one stays.
  expect(mockUpsert).toHaveBeenCalledTimes(1);

  answers[0]!();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(entries().map((r) => r.wentWell)).toEqual(['a walk, and a long lunch']);
  answers[1]!();
  await Promise.all([first, second]);
  expect(mockUpsert).toHaveBeenLastCalledWith(
    expect.objectContaining({ wentWell: 'a walk, and a long lunch' }),
  );
});

it('does not let a save waiting from earlier land after a newer one', async () => {
  const landed: string[] = [];
  mockUpsert.mockRejectedValueOnce(new Error('Failed to fetch'));
  await write('a walk');
  mockUpsert.mockImplementation(async (entry: Reflection) => {
    landed.push(entry.wentWell);
    return { ...entry };
  });
  await write('a walk, and a long lunch');
  await flush('user-1');

  expect(landed).toEqual(['a walk, and a long lunch']);
  expect(useSyncQueue.getState().ops).toEqual([]);
});
