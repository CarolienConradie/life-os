import type { Routine } from '@/types';
import { describeReminder, parseRoutineReminder, sameReminder } from '@/utils/routineReminder';

import { routineReminderPlan } from './reminderScheduler';

/**
 * A routine's own reminder (migration 0063): on or off, a lead time, and an
 * opt-in nudge after the start if it hasn't been started.
 */

const TODAY = '2026-10-14';
const NOW = new Date(`${TODAY}T05:00:00`);

function routine(patch: Partial<Routine> = {}): Routine {
  return {
    id: 'r1',
    userId: 'local',
    name: 'Morning flow',
    type: 'morning',
    days: [],
    startTime: '07:00',
    steps: [
      { id: 'wake', title: 'Wake', durationMinutes: 3, essential: true },
      { id: 'stretch', title: 'Stretch', durationMinutes: 15 },
    ],
    completedStepIds: [],
    lastCompletedOn: TODAY,
    active: true,
    createdAt: '2026-10-01T05:00:00.000Z',
    updatedAt: '2026-10-01T05:00:00.000Z',
    ...patch,
  } as Routine;
}

const todays = (r: Routine, now = NOW) =>
  routineReminderPlan([r], now).filter((p) => p.id.endsWith(TODAY));

describe('a routine’s own reminder', () => {
  it('reminds at the start when it says nothing', () => {
    const [only] = todays(routine());
    expect(only!.when).toEqual(new Date(`${TODAY}T07:00:00`));
    expect(only!.title).toBe('Morning flow');
  });

  it('comes early by its lead time, and says so', () => {
    const [only] = todays(routine({ reminder: { enabled: true, leadMinutes: 10 } }));
    expect(only!.when).toEqual(new Date(`${TODAY}T06:50:00`));
    expect(only!.title).toBe('Morning flow in 10 min');
  });

  it('is silent for this routine alone when off', () => {
    expect(
      routineReminderPlan([routine({ reminder: { enabled: false, leadMinutes: 0 } })], NOW),
    ).toEqual([]);
  });

  it('nudges after the start if it hasn’t begun, with the ways through', () => {
    const plan = todays(
      routine({ reminder: { enabled: true, leadMinutes: 0, followUpMinutes: 15 } }),
    );
    const nudge = plan.find((p) => p.id.startsWith('routine-nudge-'))!;
    expect(nudge.when).toEqual(new Date(`${TODAY}T07:15:00`));
    expect(nudge.body).toBe('Not started yet. Essentials take 3 min.');
  });

  it('drops today’s nudge once the routine is under way', () => {
    const started = routine({
      reminder: { enabled: true, leadMinutes: 0, followUpMinutes: 15 },
      startLog: [{ date: TODAY, at: `${TODAY}T07:05:00.000Z` }],
    });
    expect(todays(started, new Date(`${TODAY}T07:06:00`))).toEqual([]);
  });

  it('still nudges after a start that has passed, if nothing began', () => {
    const plan = todays(
      routine({ reminder: { enabled: true, leadMinutes: 0, followUpMinutes: 15 } }),
      new Date(`${TODAY}T07:05:00`),
    );
    expect(plan.map((p) => p.id)).toEqual([`routine-nudge-r1-${TODAY}`]);
  });
});

describe('reading and comparing the setting', () => {
  it('reads a stored setting, and falls back rather than switching off', () => {
    expect(parseRoutineReminder({ enabled: true, leadMinutes: 10, followUpMinutes: 15 })).toEqual({
      enabled: true,
      leadMinutes: 10,
      followUpMinutes: 15,
    });
    expect(parseRoutineReminder({ leadMinutes: 'soon' })).toEqual({
      enabled: true,
      leadMinutes: 0,
    });
    expect(parseRoutineReminder(null)).toBeUndefined();
    expect(parseRoutineReminder([1])).toBeUndefined();
  });

  it('treats the default and its spelled-out form as the same', () => {
    expect(sameReminder(undefined, { enabled: true, leadMinutes: 0 })).toBe(true);
    expect(sameReminder(undefined, { enabled: true, leadMinutes: 5 })).toBe(false);
  });

  it('says what it does', () => {
    expect(describeReminder()).toBe('At the start');
    expect(describeReminder({ enabled: true, leadMinutes: 10, followUpMinutes: 15 })).toBe(
      '10 min before · a nudge 15 min after if not started',
    );
    expect(describeReminder({ enabled: false, leadMinutes: 0 })).toBe('Off');
  });
});
