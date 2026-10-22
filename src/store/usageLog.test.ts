let mockConfigured = true;
jest.mock('@/services/supabase', () => ({
  get isSupabaseConfigured() {
    return mockConfigured;
  },
  supabase: {},
}));

import { DEMO_USER_ID } from '@/constants/demo';
import { readyOps, useSyncQueue } from '@/services/syncQueue';
import type { UiEvent, UserProfile } from '@/types';

import { useAuthStore } from './authStore';
import { useSettingsStore } from './settingsStore';
import { BATCH, createScreenTimer, logTap, releaseUsage } from './usageLog';

const UID = '7c1f9a20-3b4d-4e51-9a62-8d0f5c2b1e33';

function signInAs(id: string | null) {
  useAuthStore.setState({
    session: null,
    profile: id ? ({ id, displayName: 'A' } as UserProfile) : null,
  });
}

const queued = () => useSyncQueue.getState().ops;
const events = () => queued().flatMap((o) => o.payload.items as UiEvent[]);

beforeEach(() => {
  mockConfigured = true;
  useSyncQueue.setState({ ops: [], retired: [], inFlightOpId: null, hydrated: true });
  useSettingsStore.setState({ usageLogging: true });
  signInAs(UID);
});

afterAll(() => signInAs(null));

describe('logTap', () => {
  it('queues the tap for the account, as its name and nothing else', () => {
    logTap('habit.tick');

    const [event] = events();
    expect(Object.keys(event!).sort()).toEqual([
      'device',
      'id',
      'kind',
      'name',
      'occurredAt',
      'userId',
    ]);
    expect(event).toMatchObject({ kind: 'tap', name: 'habit.tick', userId: UID, device: 'ios' });
    expect(queued()[0]).toMatchObject({ entity: 'uiEvents', kind: 'create', userId: UID });
  });

  it('gives every event its own id, so a replayed batch adds nothing twice', () => {
    logTap('routine.step.done');
    logTap('routine.step.done');

    const [a, b] = events();
    expect(a!.id).not.toBe(b!.id);
  });

  it('records nothing once switched off', () => {
    useSettingsStore.setState({ usageLogging: false });
    logTap('task.capture.line');

    expect(queued()).toHaveLength(0);
  });

  it('records nothing in the demo', () => {
    signInAs(DEMO_USER_ID);
    logTap('task.capture.line');

    expect(queued()).toHaveLength(0);
  });

  it('records nothing signed out', () => {
    signInAs(null);
    logTap('task.capture.line');

    expect(queued()).toHaveLength(0);
  });

  it('records nothing without a backend to send it to', () => {
    mockConfigured = false;
    logTap('task.capture.line');

    expect(queued()).toHaveLength(0);
  });
});

describe('batching', () => {
  it('turns a busy morning into one held request, not one per tap', () => {
    for (let i = 0; i < 40; i++) logTap('habit.tick');

    expect(queued()).toHaveLength(1);
    expect(events()).toHaveLength(40);
    expect(readyOps(queued(), UID)).toHaveLength(0);
  });

  it('sends a full batch at once and starts another', () => {
    for (let i = 0; i <= BATCH.maxItems; i++) logTap('habit.tick');

    expect(queued()).toHaveLength(2);
    expect(readyOps(queued(), UID)).toHaveLength(1);
  });

  it('releases what is held when the app leaves the foreground', () => {
    logTap('habit.tick');

    expect(releaseUsage()).toBe(UID);
    expect(readyOps(queued(), UID)).toHaveLength(1);
  });

  it('has nothing to release for the demo', () => {
    signInAs(DEMO_USER_ID);
    expect(releaseUsage()).toBeNull();
  });
});

describe('createScreenTimer', () => {
  function setup() {
    let t = 1_000;
    const views: [string, number, number][] = [];
    const timer = createScreenTimer(
      (name, since, ms) => views.push([name, since, ms]),
      () => t,
    );
    return { timer, views, at: (ms: number) => (t = ms) };
  }

  it('records a view when the next screen comes, stamped with when it began', () => {
    const { timer, views, at } = setup();
    timer.show('Dashboard');
    at(31_000);
    timer.show('Habits');

    expect(views).toEqual([['Dashboard', 1_000, 30_000]]);
  });

  it('counts the same screen with new params as one view', () => {
    const { timer, views, at } = setup();
    timer.show('HabitDetail');
    at(5_000);
    timer.show('HabitDetail');
    at(9_000);
    timer.show('Habits');

    expect(views).toEqual([['HabitDetail', 1_000, 8_000]]);
  });

  it('ends the view when the app leaves, and does not count the time away', () => {
    const { timer, views, at } = setup();
    timer.show('Dashboard');
    at(11_000);
    timer.pause();
    timer.pause();
    at(8 * 60 * 60_000);
    timer.resume();
    at(8 * 60 * 60_000 + 4_000);
    timer.show('Tasks');

    expect(views).toEqual([
      ['Dashboard', 1_000, 10_000],
      ['Dashboard', 8 * 60 * 60_000, 4_000],
    ]);
  });

  it('ignores a navigation that has no screen in front yet', () => {
    const { timer, views } = setup();
    timer.show(undefined);
    timer.pause();

    expect(views).toEqual([]);
  });
});

describe('screen views', () => {
  it('reach the queue with their time on screen', () => {
    let t = Date.parse('2026-10-22T07:00:00.000Z');
    const timer = createScreenTimer(undefined, () => t);
    timer.show('Dashboard');
    t += 42_000;
    timer.show('Habits');

    expect(events()).toEqual([
      expect.objectContaining({
        kind: 'screen_view',
        name: 'Dashboard',
        occurredAt: '2026-10-22T07:00:00.000Z',
        durationMs: 42_000,
      }),
    ]);
  });

  it('count a tab left showing for days as a day at most', () => {
    let t = 0;
    const timer = createScreenTimer(undefined, () => t);
    timer.show('Dashboard');
    t = 3 * 24 * 60 * 60_000;
    timer.pause();

    expect(events()[0]!.durationMs).toBe(24 * 60 * 60_000);
  });

  it('drop a name that is not an id rather than send it', () => {
    let t = 0;
    const timer = createScreenTimer(undefined, () => t);
    timer.show('Call the dentist');
    t = 1_000;
    timer.pause();

    expect(queued()).toHaveLength(0);
  });
});
