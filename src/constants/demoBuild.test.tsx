import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

/**
 * The public demo build (EXPO_PUBLIC_DEMO=1) and the invite-only app are the
 * same code, split by one flag read when the bundle is built. These tests load
 * the app's modules fresh under each value of the flag — with real-looking
 * Supabase credentials in the environment both times, which the demo must
 * ignore — and check what each build actually does.
 *
 * supabase-js itself is replaced, so "never creates a client" is a count of
 * `createClient` calls rather than a reading of the code; `fetch` is replaced
 * too, so "nothing reaches the network" is a count of requests.
 */

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    auth: {
      getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
    },
    from: jest.fn(),
    channel: jest.fn(),
    functions: { invoke: jest.fn() },
  })),
}));

// The navigator is the part of the tree these tests are not about, and the
// heaviest; App's own boot decision is what is under test.
jest.mock('@/navigation/RootNavigator', () => ({ RootNavigator: () => null }));

jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
// No native gesture module under Jest; App only needs its root view to render.
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual('react-native-gesture-handler'),
  GestureHandlerRootView: jest.requireActual('react-native').View,
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const URL = 'https://abcdefghijklmnop.supabase.co';
const KEY = 'a-real-looking-anon-key';
const ENV_KEYS = [
  'EXPO_PUBLIC_DEMO',
  'EXPO_PUBLIC_SUPABASE_URL',
  'EXPO_PUBLIC_SUPABASE_ANON_KEY',
  'EXPO_PUBLIC_VAPID_PUBLIC_KEY',
] as const;
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const savedFetch = global.fetch;

/**
 * For the tests that render the whole App from a fresh module registry. That
 * loads every store, screen helper and the seed again, uncached and — in CI —
 * under coverage instrumentation: about 16 s cold with coverage on a laptop,
 * against Jest's 5 s default, and under one second warm. A slow load, not a
 * hang, so the limit has room for a slower runner.
 */
const RENDERS_APP_MS = 60_000;

type RTL = typeof import('@testing-library/react-native/pure');
/** The renderer of the build loaded last, to unmount what it rendered. */
let current: RTL | null = null;
afterEach(() => {
  current?.cleanup();
  current = null;
});

/* eslint-disable @typescript-eslint/no-require-imports -- a fresh module registry per build is the point */
function load(demo: boolean) {
  process.env.EXPO_PUBLIC_SUPABASE_URL = URL;
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = KEY;
  process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY = 'a-vapid-key';
  if (demo) process.env.EXPO_PUBLIC_DEMO = '1';
  else delete process.env.EXPO_PUBLIC_DEMO;

  jest.resetModules();
  const fetch = jest.fn(() => Promise.reject(new Error('no network in this test')));
  global.fetch = fetch as unknown as typeof global.fetch;

  return {
    fetch,
    createClient: require('@supabase/supabase-js').createClient as jest.Mock,
    demo: require('./demo') as typeof import('./demo'),
    config: require('./config') as typeof import('./config'),
    supabase: require('@/services/supabase') as typeof import('@/services/supabase'),
    // React and the renderer come from the same fresh registry as the app, or
    // the app's hooks would be talking to a different React.
    React: require('react') as typeof import('react'),
    // `pure`: the main entry registers its cleanup hooks on import, which
    // cannot happen inside a test. Cleanup is done by hand below instead.
    rtl: (current = require('@testing-library/react-native/pure')) as RTL,
  };
}
/* eslint-enable @typescript-eslint/no-require-imports */

afterAll(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  global.fetch = savedFetch;
});

/* eslint-disable @typescript-eslint/no-require-imports */
describe('the public demo build (EXPO_PUBLIC_DEMO=1)', () => {
  it('treats Supabase and push as unset, whatever the environment says', () => {
    const { demo, config } = load(true);
    expect(demo.IS_DEMO_BUILD).toBe(true);
    expect(config.isSupabaseConfigured).toBe(false);
    expect(config.config.supabase).toEqual({ url: '', anonKey: '' });
    expect(config.config.push.vapidPublicKey).toBe('');
  });

  it('never creates a Supabase client, and the stand-in refuses any use', () => {
    const { createClient, supabase } = load(true);
    expect(createClient).not.toHaveBeenCalled();
    expect(() => supabase.supabase.from).toThrow(/demo build has no Supabase client/);
    expect(() => supabase.supabase.functions).toThrow(/demo build has no Supabase client/);
    expect(() => supabase.supabase.channel).toThrow(/demo build has no Supabase client/);
  });

  it(
    'opens on the seeded demo with the banner, not on Welcome, and asks no server',
    async () => {
      const { React, rtl, createClient, fetch, demo } = load(true);
      const { syncEngine } = require('@/services/syncEngine');
      const start = jest.spyOn(syncEngine, 'start');
      const { useAuthStore } = require('@/store/authStore');
      const initialize = jest.spyOn(useAuthStore.getState(), 'initialize');
      const App = require('../../App').default;

      rtl.render(React.createElement(App));
      await rtl.waitFor(() => expect(useAuthStore.getState().status).toBe('authenticated'));

      expect(rtl.screen.getByText(demo.DEMO_BANNER_TEXT)).toBeTruthy();
      const { profile, session } = useAuthStore.getState();
      expect(session).toBeNull();
      expect(profile?.id).toBe(demo.DEMO_USER_ID);
      // Onboarded, so RootNavigator goes straight to the app.
      expect(profile?.onboardingComplete).toBe(true);
      expect(initialize).not.toHaveBeenCalled();
      expect(start).not.toHaveBeenCalled();
      expect(createClient).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    },
    RENDERS_APP_MS,
  );

  it('is seeded with enough to look lived-in and to clear the analytics gates', async () => {
    load(true);
    const seed = require('@/utils/demoSeed');
    require('@/utils/activateDemo').activateDemo();
    // What useBootstrapData runs once the status is authenticated: it must not
    // read an empty device over the top of the seed.
    await require('@/services/dataLoad').loadAllSlices();

    const tasks = require('@/store/tasksStore').useTasksStore.getState().tasks;
    const habits = require('@/store/habitsStore').useHabitsStore.getState().habits;
    const routines = require('@/store/routinesStore').useRoutinesStore.getState().routines;
    const daily = require('@/store/dailyStateStore').useDailyStateStore.getState().entries;
    expect(tasks).toHaveLength(seed.demoTasks.length);
    expect(habits).toHaveLength(seed.demoHabits.length);
    expect(routines).toHaveLength(seed.demoRoutines.length);
    expect(tasks.length).toBeGreaterThan(5);
    expect(habits.length).toBeGreaterThan(5);
    // Six weeks of check-ins is what the widest finding's gate needs.
    const days = new Set(daily.map((e: { eventDate: string }) => e.eventDate));
    expect(days.size).toBeGreaterThanOrEqual(42);
  });

  it('keeps what the visitor does on the device: no outbox, no usage log, no model', async () => {
    const { fetch } = load(true);
    require('@/utils/activateDemo').activateDemo();
    const { useSyncQueue } = require('@/services/syncQueue');
    const before = useSyncQueue.getState().ops.length;

    const task = await require('@/store/tasksStore')
      .useTasksStore.getState()
      .add({ title: 'Try the demo', category: 'personal', priority: 'low', recurrence: 'none' });
    require('@/store/usageLog').logTap('task.capture.line');
    const outcome = await require('@/services/phrasingService').phraseFindings([]);

    expect(require('@/store/tasksStore').useTasksStore.getState().tasks).toContainEqual(task);
    expect(useSyncQueue.getState().ops).toHaveLength(before);
    expect(outcome).toEqual({ status: 'unavailable' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('starts over on Reset demo instead of signing out', () => {
    load(true);
    const { activateDemo, resetDemo } = require('@/utils/activateDemo');
    const { useTasksStore } = require('@/store/tasksStore');
    const { useAuthStore } = require('@/store/authStore');
    const seeded = require('@/utils/demoSeed').demoTasks.length;
    activateDemo();
    useTasksStore.setState({ tasks: [] });

    resetDemo();

    expect(useTasksStore.getState().tasks).toHaveLength(seeded);
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('says the language-model summaries are off, where they would be', () => {
    const { React, rtl, demo } = load(true);
    const { PlainLanguageCard } = require('@/features/analytics/PlainLanguageCard');
    rtl.render(React.createElement(PlainLanguageCard, { summary: null, loading: false }));
    expect(rtl.screen.getByText(demo.AI_OFF_IN_DEMO_MESSAGE)).toBeTruthy();
  });
});

describe('the app (flag off)', () => {
  it('connects to Supabase exactly as before', () => {
    const { demo, config, createClient } = load(false);
    require('@/services/supabase');
    expect(demo.IS_DEMO_BUILD).toBe(false);
    expect(config.isSupabaseConfigured).toBe(true);
    expect(config.config.supabase).toEqual({ url: URL, anonKey: KEY });
    expect(createClient).toHaveBeenCalledTimes(1);
    expect(createClient.mock.calls[0]?.[0]).toBe(URL);
  });

  it(
    'boots through auth to the sign-in flow, with no banner',
    async () => {
      const { React, rtl, demo } = load(false);
      const { useAuthStore } = require('@/store/authStore');
      const App = require('../../App').default;

      rtl.render(React.createElement(App));
      await rtl.waitFor(() => expect(useAuthStore.getState().status).toBe('unauthenticated'));
      expect(rtl.screen.queryByText(demo.DEMO_BANNER_TEXT)).toBeNull();
    },
    RENDERS_APP_MS,
  );

  it('offers no sign-up on Welcome: Sign in, and the invite-only note', () => {
    const { React, rtl, demo } = load(false);
    const { WelcomeScreen } = require('@/screens/WelcomeScreen');
    rtl.render(React.createElement(WelcomeScreen));

    expect(rtl.screen.queryByText('Get started')).toBeNull();
    expect(rtl.screen.queryByText(/create an account/i)).toBeNull();
    expect(rtl.screen.getByText(demo.INVITE_ONLY_MESSAGE)).toBeTruthy();
    rtl.fireEvent.press(rtl.screen.getByText('Sign in'));
    expect(mockNavigate).toHaveBeenCalledWith('Auth');
  });

  it('offers no sign-up on the sign-in screen either', () => {
    const { React, rtl, demo } = load(false);
    const { AuthScreen } = require('@/screens/AuthScreen');
    rtl.render(React.createElement(AuthScreen));

    expect(rtl.screen.queryByText(/create/i)).toBeNull();
    expect(rtl.screen.queryByText(/your name/i)).toBeNull();
    expect(rtl.screen.getByText(demo.INVITE_ONLY_MESSAGE)).toBeTruthy();
  });
});
/* eslint-enable @typescript-eslint/no-require-imports */

describe('both builds', () => {
  it('leave no way to create an account anywhere in the app', () => {
    const root = path.join(__dirname, '..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
          if (/auth\.signUp\s*\(/.test(fs.readFileSync(full, 'utf8'))) offenders.push(full);
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });

  it('get a Metro cache each, so one build never ships as the other', () => {
    // Metro's config loader is ESM-only in places Jest's transform does not
    // reach, so it is read the way the CLI reads it: in Node.
    const versionFor = (demo: boolean) =>
      execFileSync(
        process.execPath,
        ['-e', "process.stdout.write(String(require('./metro.config.js').cacheVersion))"],
        {
          cwd: path.join(__dirname, '..', '..'),
          env: { ...process.env, EXPO_PUBLIC_DEMO: demo ? '1' : '' },
          encoding: 'utf8',
        },
      );
    expect(versionFor(false)).toMatch(/app$/);
    expect(versionFor(true)).toMatch(/demo$/);
  });
});
