import type { Task } from '@/types';

import { addDays, todayISO } from './date';
import {
  buildDayTimeline,
  DEFAULT_BLOCK_MINUTES,
  minutesOfDay,
  timeOfMinutes,
} from './dayTimeline';

function mk(over: Partial<Task> = {}): Task {
  return {
    id: 't',
    userId: 'u',
    title: 'T',
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

const DAY = '2026-03-10';

describe('minutesOfDay / timeOfMinutes', () => {
  it('round-trips a time', () => {
    expect(minutesOfDay('09:30')).toBe(570);
    expect(minutesOfDay('00:00')).toBe(0);
    expect(minutesOfDay(undefined)).toBeNull();
    expect(minutesOfDay('bad')).toBeNull();
    expect(timeOfMinutes(570)).toBe('09:30');
    expect(timeOfMinutes(0)).toBe('00:00');
  });

  it('clamps out-of-range minutes', () => {
    expect(timeOfMinutes(-30)).toBe('00:00');
    expect(timeOfMinutes(24 * 60 + 100)).toBe('23:59');
  });
});

describe('buildDayTimeline', () => {
  it('splits timed vs unscheduled tasks for the day', () => {
    const { blocks, unscheduled } = buildDayTimeline(
      [
        mk({ id: 'timed', dueDate: DAY, dueTime: '09:00', estimateMinutes: 60 }),
        mk({ id: 'untimed', dueDate: DAY }),
        mk({ id: 'other-day', dueDate: '2026-03-11', dueTime: '10:00' }),
      ],
      DAY,
    );
    expect(blocks.map((b) => b.task.id)).toEqual(['timed']);
    expect(blocks[0]!.startMinutes).toBe(540);
    expect(blocks[0]!.durationMinutes).toBe(60);
    expect(unscheduled.map((u) => u.task.id)).toEqual(['untimed']);
  });

  it('defaults duration when a timed task has no estimate', () => {
    const { blocks } = buildDayTimeline([mk({ dueDate: DAY, dueTime: '08:00' })], DAY);
    expect(blocks[0]!.durationMinutes).toBe(DEFAULT_BLOCK_MINUTES);
  });

  it('assigns side-by-side lanes to overlapping blocks', () => {
    const { blocks } = buildDayTimeline(
      [
        mk({ id: 'a', dueDate: DAY, dueTime: '09:00', estimateMinutes: 60 }),
        mk({ id: 'b', dueDate: DAY, dueTime: '09:30', estimateMinutes: 60 }),
      ],
      DAY,
    );
    const byId = Object.fromEntries(blocks.map((b) => [b.task.id, b]));
    expect(byId.a!.lane).toBe(0);
    expect(byId.b!.lane).toBe(1);
    expect(byId.a!.laneCount).toBe(2);
    expect(byId.b!.laneCount).toBe(2);
  });

  it('keeps non-overlapping blocks in a single lane', () => {
    const { blocks } = buildDayTimeline(
      [
        mk({ id: 'a', dueDate: DAY, dueTime: '09:00', estimateMinutes: 30 }),
        mk({ id: 'b', dueDate: DAY, dueTime: '10:00', estimateMinutes: 30 }),
      ],
      DAY,
    );
    for (const b of blocks) {
      expect(b.lane).toBe(0);
      expect(b.laneCount).toBe(1);
    }
  });

  it('reuses a freed lane after an overlap cluster ends', () => {
    // a & b overlap (2 lanes); c starts after both end → back to 1 lane.
    const { blocks } = buildDayTimeline(
      [
        mk({ id: 'a', dueDate: DAY, dueTime: '09:00', estimateMinutes: 60 }),
        mk({ id: 'b', dueDate: DAY, dueTime: '09:30', estimateMinutes: 30 }),
        mk({ id: 'c', dueDate: DAY, dueTime: '11:00', estimateMinutes: 30 }),
      ],
      DAY,
    );
    const byId = Object.fromEntries(blocks.map((b) => [b.task.id, b]));
    expect(byId.c!.lane).toBe(0);
    expect(byId.c!.laneCount).toBe(1);
  });

  it('includes a recurring task whose occurrence lands on the day', () => {
    const daily = mk({ id: 'rec', recurrence: 'daily', dueDate: DAY, dueTime: '07:00' });
    const nextDay = buildDayTimeline([daily], '2026-03-11');
    expect(nextDay.blocks.map((b) => b.task.id)).toEqual(['rec']);
  });

  it('keeps a recurring occurrence done that day, as done — the way a one-off stays', () => {
    const daily = mk({
      id: 'rec',
      recurrence: 'daily',
      dueDate: '2026-03-11',
      dueTime: '07:00',
      completionLog: [{ date: DAY, status: 'completed', completedAt: 'x' }],
    });
    const { blocks } = buildDayTimeline([daily], DAY);
    expect(blocks.map((b) => [b.task.id, b.completed])).toEqual([['rec', true]]);
  });

  it('excludes a recurring occurrence skipped for the day', () => {
    // Skipping said "not today" — re-showing it just asks again.
    const daily = mk({
      id: 'rec',
      recurrence: 'daily',
      dueDate: DAY,
      dueTime: '07:00',
      completionLog: [{ date: DAY, status: 'skipped', completedAt: 'x' }],
    });
    expect(buildDayTimeline([daily], DAY).blocks).toHaveLength(0);
  });

  it('keeps a skipped occurrence out of the unscheduled tray too', () => {
    const daily = mk({
      id: 'rec',
      recurrence: 'daily',
      dueDate: DAY,
      completionLog: [{ date: DAY, status: 'skipped', completedAt: 'x' }],
    });
    expect(buildDayTimeline([daily], DAY).unscheduled).toHaveLength(0);
  });

  it('still shows a skip logged for a *different* day', () => {
    const daily = mk({
      id: 'rec',
      recurrence: 'daily',
      dueDate: DAY,
      dueTime: '07:00',
      completionLog: [{ date: '2026-03-11', status: 'skipped', completedAt: 'x' }],
    });
    expect(buildDayTimeline([daily], DAY).blocks.map((b) => b.task.id)).toEqual(['rec']);
  });

  it('keeps a missed occurrence visible — unresolved, not dismissed', () => {
    const daily = mk({
      id: 'rec',
      recurrence: 'daily',
      dueDate: DAY,
      dueTime: '07:00',
      completionLog: [{ date: DAY, status: 'missed', completedAt: 'x' }],
    });
    expect(buildDayTimeline([daily], DAY).blocks.map((b) => b.task.id)).toEqual(['rec']);
  });

  it('keeps a finished untimed task out of the unscheduled tray', () => {
    const done = mk({
      id: 'd',
      dueDate: DAY,
      completed: true,
      completedAt: '2026-03-10T09:00:00.000Z',
    });
    const open = mk({ id: 'o', dueDate: DAY });
    const { unscheduled } = buildDayTimeline([done, open], DAY);
    expect(unscheduled.map((u) => u.task.id)).toEqual(['o']);
  });

  it('marks a completed one-time task block as completed', () => {
    const done = mk({
      id: 'd',
      dueDate: DAY,
      dueTime: '09:00',
      completed: true,
      completedAt: '2026-03-10T09:00:00.000Z',
    });
    expect(buildDayTimeline([done], DAY).blocks[0]!.completed).toBe(true);
  });

  it('works for today (smoke, date-relative)', () => {
    const t = mk({ dueDate: todayISO(), dueTime: '12:00' });
    expect(buildDayTimeline([t], todayISO()).blocks).toHaveLength(1);
    expect(buildDayTimeline([t], addDays(todayISO(), 1)).blocks).toHaveLength(0);
  });
});

describe('today on the plan is what today holds everywhere', () => {
  const TODAY = '2026-10-19';
  // These read the real clock for "today"; pinned so they mean the same thing
  // on any day the suite runs.
  beforeAll(() => {
    jest.useFakeTimers({
      now: new Date(`${TODAY}T10:00:00`),
      doNotFake: ['nextTick', 'setImmediate'],
    });
  });
  afterAll(() => {
    jest.useRealTimers();
  });

  it('puts an overdue one-off in the tray, ready to be given a time', () => {
    const late = mk({ id: 'late', dueDate: '2026-10-16' });
    expect(buildDayTimeline([late], TODAY).unscheduled.map((u) => u.task.id)).toEqual(['late']);
  });

  it('keeps a weekly task owed from last week, as the occurrence it is', () => {
    const plants = mk({ id: 'plants', recurrence: 'weekly', dueDate: '2026-10-14' });
    const [item] = buildDayTimeline([plants], TODAY).unscheduled;
    expect(item?.task.id).toBe('plants');
    expect(item?.occurrenceDate).toBe('2026-10-14');
  });

  it('leaves an undated task off — it is Anytime, not today', () => {
    expect(buildDayTimeline([mk({ id: 'anytime' })], TODAY).unscheduled).toHaveLength(0);
  });

  it('keeps a repeating task ticked today as a done block, as a one-off ticked today', () => {
    const now = new Date(`${TODAY}T09:30:00`).toISOString();
    const once = mk({
      id: 'once',
      dueDate: TODAY,
      dueTime: '09:00',
      completed: true,
      completedAt: now,
    });
    const daily = mk({
      id: 'daily',
      recurrence: 'daily',
      dueDate: '2026-10-20',
      dueTime: '08:00',
      completionLog: [{ date: TODAY, status: 'completed', completedAt: now }],
    });
    const { blocks } = buildDayTimeline([once, daily], TODAY);
    expect(blocks.map((b) => [b.task.id, b.completed]).sort()).toEqual([
      ['daily', true],
      ['once', true],
    ]);
  });

  it('places an overdue occurrence by its own override', () => {
    const plants = mk({
      id: 'plants',
      recurrence: 'weekly',
      dueDate: '2026-10-14',
      dueTime: '08:00',
      overrides: { '2026-10-14': { dueTime: '17:00' } },
    });
    expect(buildDayTimeline([plants], TODAY).blocks[0]!.startMinutes).toBe(17 * 60);
  });
});
