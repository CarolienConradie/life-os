import type { Habit, RoutineStep } from '@/types';

import {
  canStack,
  stackAmount,
  stackedBy,
  stackedOn,
  stackLogPatch,
  unstackLogPatch,
} from './habitStack';

const DAY = '2026-10-14';
const NOW = new Date(`${DAY}T07:14:00`);
const VIA = { routineId: 'morning', stepId: 'meditate' };

function habit(patch: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    userId: 'local',
    name: 'Meditate',
    icon: 'leaf-outline',
    color: '#7E9B8A',
    category: 'wellness',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    archived: false,
    createdAt: '2026-01-01T06:00:00.000Z',
    updatedAt: '2026-01-01T06:00:00.000Z',
    ...patch,
  } as Habit;
}

const minutes = (target = 10) =>
  habit({ measure: { kind: 'minutes', target, unit: 'min' } } as Partial<Habit>);
const step = (patch: Partial<RoutineStep> = {}): RoutineStep => ({
  id: 'meditate',
  title: 'Meditation',
  durationMinutes: 10,
  habit: { id: 'h1' },
  ...patch,
});

describe('logging a step toward its habit', () => {
  it('ticks a habit counted in taps, and says where it was done', () => {
    const patch = stackLogPatch(habit(), DAY, VIA, undefined, NOW, DAY)!;
    const after = { ...habit(), ...patch };
    expect(after.completedDates).toEqual([DAY]);
    expect(stackedOn(after, DAY)).toEqual(VIA);
    expect(after.completionLog?.[0]?.at).toBe(NOW.toISOString());
  });

  it('logs nothing once the day is already done — a step adds no extra tap', () => {
    const done = habit({ completedDates: [DAY] });
    expect(stackLogPatch(done, DAY, VIA, undefined, NOW, DAY)).toBeNull();
  });

  it('logs a step once, however often it is asked', () => {
    const once = { ...habit(), ...stackLogPatch(habit(), DAY, VIA, undefined, NOW, DAY)! };
    expect(stackLogPatch(once, DAY, VIA, undefined, NOW, DAY)).toBeNull();
    expect(stackedBy(once, DAY, VIA)).toBe(true);
  });

  it('counts a timed step’s minutes toward a habit in minutes, meeting the day', () => {
    const h = minutes(10);
    const patch = stackLogPatch(h, DAY, VIA, stackAmount(h, step()), NOW, DAY)!;
    const after = { ...h, ...patch };
    expect(after.amountLog).toEqual([{ date: DAY, value: 10, at: NOW.toISOString(), via: VIA }]);
    expect(after.completedDates).toEqual([DAY]);
    expect(stackedOn(after, DAY)).toEqual(VIA);
  });

  it('logs nothing for a measured habit when the step says nothing about how much', () => {
    const h = habit({ measure: { kind: 'amount', target: 2000, unit: 'ml' } } as Partial<Habit>);
    expect(stackAmount(h, step())).toBeUndefined();
    expect(stackLogPatch(h, DAY, VIA, undefined, NOW, DAY)).toBeNull();
    expect(stackAmount(h, step({ habit: { id: 'h1', amount: 250 } }))).toBe(250);
  });

  it('never counts toward a quit habit or an archived one', () => {
    expect(canStack(habit({ kind: 'quit' }))).toBe(false);
    expect(canStack(habit({ archived: true }))).toBe(false);
    expect(stackLogPatch(habit({ kind: 'quit' }), DAY, VIA, undefined, NOW, DAY)).toBeNull();
  });

  it('clears a skip recorded for the day, as any log does', () => {
    const skipped = habit({
      skips: [{ date: DAY, keepStreak: true, createdAt: NOW.toISOString() }],
    });
    expect(stackLogPatch(skipped, DAY, VIA, undefined, NOW, DAY)!.skips).toEqual([]);
  });
});

describe('taking a step’s log back', () => {
  it('removes exactly the step’s tick and keeps one logged by hand', () => {
    const twice = habit({
      targetPerPeriod: 2,
      completedDates: [DAY, DAY],
      completionLog: [
        { date: DAY, at: `${DAY}T06:50:00.000Z` },
        { date: DAY, at: NOW.toISOString(), via: VIA },
      ],
    });
    const after = { ...twice, ...unstackLogPatch(twice, DAY, VIA, NOW, DAY)! };
    expect(after.completedDates).toEqual([DAY]);
    expect(after.completionLog).toEqual([{ date: DAY, at: `${DAY}T06:50:00.000Z` }]);
  });

  it('is nothing to take back when the step logged nothing', () => {
    expect(unstackLogPatch(habit({ completedDates: [DAY] }), DAY, VIA, NOW, DAY)).toBeNull();
  });

  it('takes back a step’s minutes; a day still met by hand stays done, not "in the routine"', () => {
    const h = {
      ...minutes(10),
      completedDates: [DAY],
      amountLog: [
        { date: DAY, value: 12, at: `${DAY}T06:30:00.000Z` },
        { date: DAY, value: 10, at: NOW.toISOString(), via: VIA },
      ],
      completionLog: [{ date: DAY, at: NOW.toISOString(), via: VIA }],
    };
    const after = { ...h, ...unstackLogPatch(h, DAY, VIA, NOW, DAY)! };
    expect(after.amountLog).toHaveLength(1);
    expect(after.completedDates).toEqual([DAY]);
    expect(stackedOn(after, DAY)).toBeUndefined();
  });

  it('un-meets a day the step’s minutes had met', () => {
    const h = minutes(10);
    const logged = { ...h, ...stackLogPatch(h, DAY, VIA, 10, NOW, DAY)! };
    const after = { ...logged, ...unstackLogPatch(logged, DAY, VIA, NOW, DAY)! };
    expect(after.amountLog).toEqual([]);
    expect(after.completedDates).toEqual([]);
  });
});
