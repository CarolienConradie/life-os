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
    expect(unscheduled.map((t) => t.id)).toEqual(['untimed']);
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

  it('excludes a recurring occurrence already completed for the day', () => {
    const daily = mk({
      id: 'rec',
      recurrence: 'daily',
      dueDate: DAY,
      dueTime: '07:00',
      completionLog: [{ date: DAY, status: 'completed', completedAt: 'x' }],
    });
    expect(buildDayTimeline([daily], DAY).blocks).toHaveLength(0);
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
    expect(unscheduled.map((t) => t.id)).toEqual(['o']);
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
