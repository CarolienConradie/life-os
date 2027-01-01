import type AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';

import type { UserProfile } from '@/types';

/**
 * The demo's data, end to end: seeded, played with, left — and then a real
 * account signed into on the same device.
 *
 * Its rows carry real ids, so once one reached that account's stores, `load()`
 * read it as a row the server had not received yet and queued it as a create:
 * ninety days of somebody else's tasks, habits and check-ins uploaded to the
 * account. There were three ways out of the demo that carried them:
 *
 *   • closing the app part-way — every change in the demo wrote its store,
 *     seeds and all, to the device's cache, which a reload keeps;
 *   • signing out — that clears the cache, but the stores in memory kept the
 *     seeds, and the next sign-in loaded them as its own;
 *   • a real sign-in arriving while still in it — the same, without the sign-out.
 */

jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: true, supabase: {} }));
jest.mock('@/services/syncEngine', () => ({
  syncEngine: { start: jest.fn(), stop: jest.fn(), flush: jest.fn() },
}));
jest.mock('@/services/sentry', () => ({ setUser: jest.fn(), captureException: jest.fn() }));

// A brand-new account: nothing on the server yet, for every slice.
const mockNothing = () => Promise.resolve([]);
jest.mock('@/services/tasksService', () => ({ tasksService: { list: mockNothing } }));
jest.mock('@/services/habitsService', () => ({ habitsService: { list: mockNothing } }));
jest.mock('@/services/routinesService', () => ({ routinesService: { list: mockNothing } }));
jest.mock('@/services/morningService', () => ({ morningService: { list: mockNothing } }));
jest.mock('@/services/reflectionService', () => ({ reflectionService: { list: mockNothing } }));
jest.mock('@/services/dailyStateService', () => ({ dailyStateService: { list: mockNothing } }));
jest.mock('@/services/moodService', () => ({ moodService: { list: mockNothing } }));
jest.mock('@/services/dayContextService', () => ({ dayContextService: { list: mockNothing } }));
jest.mock('@/services/ritualSkipService', () => ({ ritualSkipService: { list: mockNothing } }));
jest.mock('@/services/healthService', () => ({ healthService: { list: mockNothing } }));
jest.mock('@/services/appDayService', () => ({
  appDayService: { list: mockNothing, recordOpen: () => Promise.resolve() },
}));

const UID = '11111111-1111-4111-8111-111111111111';
const session = { user: { id: UID, email: 'a@b.co', user_metadata: {} } } as unknown as Session;
const mockEnsureProfile = jest.fn();
jest.mock('@/services/authService', () => ({
  authService: {
    isConfigured: () => true,
    // A cold start on a device nobody is signed into.
    getSession: () => Promise.resolve({ session: null, offline: false }),
    onAuthStateChange: () => () => {},
    ensureProfile: (...a: unknown[]) => mockEnsureProfile(...a),
    updateProfile: () => Promise.resolve(),
    signOut: () => Promise.resolve(),
  },
}));

/** The app as one launch of it sees it: every module fresh. */
/* eslint-disable @typescript-eslint/no-require-imports -- a fresh copy per launch */
function launch() {
  return {
    // The mock is a CommonJS module: the storage itself, not a `default` export.
    AsyncStorage: require('@react-native-async-storage/async-storage') as typeof AsyncStorage,
    cache: (require('@/services/storage') as typeof import('@/services/storage')).cache,
    activateDemo: (require('./activateDemo') as typeof import('./activateDemo')).activateDemo,
    seed: require('./demoSeed') as typeof import('./demoSeed'),
    syncQueue: (require('@/services/syncQueue') as typeof import('@/services/syncQueue'))
      .useSyncQueue,
    auth: (require('@/store/authStore') as typeof import('@/store/authStore')).useAuthStore,
    tasks: (require('@/store/tasksStore') as typeof import('@/store/tasksStore')).useTasksStore,
    habits: (require('@/store/habitsStore') as typeof import('@/store/habitsStore')).useHabitsStore,
    routines: (require('@/store/routinesStore') as typeof import('@/store/routinesStore'))
      .useRoutinesStore,
    morning: (require('@/store/morningStore') as typeof import('@/store/morningStore'))
      .useMorningStore,
    reflections: (require('@/store/reflectionStore') as typeof import('@/store/reflectionStore'))
      .useReflectionStore,
    dailyState: (require('@/store/dailyStateStore') as typeof import('@/store/dailyStateStore'))
      .useDailyStateStore,
    mood: (require('@/store/moodCheckInStore') as typeof import('@/store/moodCheckInStore'))
      .useMoodCheckInStore,
    dayContext: (require('@/store/dayContextStore') as typeof import('@/store/dayContextStore'))
      .useDayContextStore,
    ritualSkips: (require('@/store/ritualSkipStore') as typeof import('@/store/ritualSkipStore'))
      .useRitualSkipStore,
    appDays: (require('@/store/appDayStore') as typeof import('@/store/appDayStore'))
      .useAppDayStore,
    health: (require('@/store/healthStore') as typeof import('@/store/healthStore')).useHealthStore,
    events: (require('@/store/eventsStore') as typeof import('@/store/eventsStore')).useEventsStore,
  };
}
/* eslint-enable @typescript-eslint/no-require-imports */

type App = ReturnType<typeof launch>;
let app: App;

/** Lets a write the store started without awaiting it land. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** Closing the app and opening it again: memory goes, the device's storage stays. */
async function reload() {
  const disk = await app.AsyncStorage.multiGet(await app.AsyncStorage.getAllKeys());
  jest.resetModules();
  app = launch();
  await app.AsyncStorage.multiSet(disk.filter((e): e is [string, string] => e[1] !== null));
}

/** Everything the bootstrap pulls once an account is signed in. */
async function loadEverything() {
  await Promise.all([
    app.tasks.getState().load(),
    app.habits.getState().load(),
    app.routines.getState().load(),
    app.morning.getState().load(),
    app.reflections.getState().load(),
    app.dailyState.getState().load(),
    app.mood.getState().load(),
    app.dayContext.getState().load(),
    app.ritualSkips.getState().load(),
    app.appDays.getState().load(),
    app.health.getState().load(),
    app.events.getState().load(),
  ]);
  await settle();
}

/** A visitor's few minutes in the demo: the app records the open, a task is ticked. */
async function playInTheDemo() {
  app.activateDemo();
  app.appDays.getState().recordOpen();
  const [first] = app.tasks.getState().tasks;
  if (!first) throw new Error('the demo seeds tasks');
  await app.tasks.getState().toggle(first.id);
  await settle();
}

/** A new account, and nothing of the demo's queued for it or shown in it. */
function expectNothingOfTheDemo() {
  expect(app.syncQueue.getState().ops).toEqual([]);

  const held = [
    ...app.tasks.getState().tasks,
    ...app.habits.getState().habits,
    ...app.routines.getState().routines,
    ...app.morning.getState().entries,
    ...app.reflections.getState().reflections,
    ...app.dailyState.getState().entries,
    ...app.mood.getState().checkIns,
    ...app.dayContext.getState().items,
    ...app.events.getState().events,
  ];
  expect(held).toEqual([]);
  expect(app.ritualSkips.getState().skips).toEqual({});
  // Today's open is the account's own — recorded once it is signed in, not before.
  expect(app.appDays.getState().days).toEqual({});
  expect(app.health.getState().days).toEqual({});
}

const account = (): UserProfile => ({ ...app.seed.demoProfile, id: UID, email: 'a@b.co' });

beforeEach(async () => {
  jest.resetModules();
  app = launch();
  await app.AsyncStorage.clear();
  mockEnsureProfile.mockReset().mockImplementation(() => Promise.resolve(account()));
});

describe('the demo leaves no data behind', () => {
  it('writes nothing it seeds or changes to the device', async () => {
    await playInTheDemo();

    expect(await app.AsyncStorage.getAllKeys()).toEqual([]);
  });

  it('closing the app part-way through it, then signing in, uploads none of it', async () => {
    await playInTheDemo();

    await reload();
    await app.auth.getState().initialize();
    await app.auth.getState().hydrateFromSession(session);
    await loadEverything();

    expectNothingOfTheDemo();
  });

  it('signing out of it, then into an account, uploads none of it', async () => {
    await playInTheDemo();

    await app.auth.getState().signOut();
    await app.auth.getState().hydrateFromSession(session);
    await loadEverything();

    expectNothingOfTheDemo();
  });

  it('a real sign-in arriving while still in it uploads none of it', async () => {
    await playInTheDemo();

    await app.auth.getState().hydrateFromSession(session);
    await loadEverything();

    expectNothingOfTheDemo();
  });

  it('a device an earlier build left it on is cleared at the next launch', async () => {
    // What a build that wrote the demo to the device left there, closed part-way
    // through it: the tasks it ticked one of, and the days it recorded opening.
    await app.cache.set('tasks', app.seed.demoTasks);
    await app.cache.set('appDays', app.seed.demoAppDays);

    await reload();
    await app.auth.getState().initialize();
    await app.auth.getState().hydrateFromSession(session);
    await loadEverything();

    expectNothingOfTheDemo();
  });

  it('a device an account is signed into keeps what it holds', async () => {
    await app.cache.set('profile', account());
    await app.cache.set('tasks', app.seed.demoTasks);

    await reload();
    await app.auth.getState().initialize();

    expect(await app.cache.get('tasks')).toHaveLength(app.seed.demoTasks.length);
  });
});
