import type { TaskReminder } from '@/types';

import {
  hasLiveReminder,
  reminderMoment,
  remindersOf,
  sameReminders,
  snoozeOptions,
  storedReminders,
  withSnooze,
} from './taskReminders';

const lead = (minutes: number): TaskReminder => ({ kind: 'before', minutes });

describe('a task’s reminders (0068)', () => {
  it('reads a task from before lists as at the time, and the switch still rules', () => {
    expect(remindersOf({ reminderEnabled: true })).toEqual([lead(0)]);
    expect(remindersOf({ reminderEnabled: false })).toEqual([]);
    const snooze: TaskReminder = { kind: 'once', at: '2026-10-21T17:00:00.000Z' };
    // Turned off on an older client: the standing ones stop, a snooze still comes.
    expect(remindersOf({ reminderEnabled: false, reminders: [lead(30), snooze] })).toEqual([
      snooze,
    ]);
  });

  it('stores "at the time" alone as the switch, and anything more as a list', () => {
    expect(storedReminders([lead(0)])).toEqual({ reminderEnabled: true, reminders: undefined });
    expect(storedReminders([])).toEqual({ reminderEnabled: false, reminders: undefined });
    expect(storedReminders([lead(0), lead(15)])).toEqual({
      reminderEnabled: true,
      reminders: [lead(0), lead(15)],
    });
    const snooze: TaskReminder = { kind: 'once', at: '2026-10-21T17:00:00.000Z' };
    expect(storedReminders([snooze])).toEqual({ reminderEnabled: false, reminders: [snooze] });
  });

  it('fires a lead before the time, a part of the day before its start, the day before on its own', () => {
    expect(reminderMoment(lead(30), '2026-10-21', '10:00')).toEqual(new Date(2026, 9, 21, 9, 30));
    expect(reminderMoment(lead(0), '2026-10-21', 'evening')).toEqual(new Date(2026, 9, 21, 18, 0));
    expect(reminderMoment(lead(15), '2026-10-21', undefined)).toBeUndefined();
    expect(reminderMoment({ kind: 'dayBefore', at: '19:30' }, '2026-11-01', undefined)).toEqual(
      new Date(2026, 9, 31, 19, 30),
    );
  });

  it('has a live reminder only with a day, and a time or the day before', () => {
    const base = { reminderEnabled: true, recurrence: 'none' as const };
    expect(hasLiveReminder({ ...base, dueDate: '2026-10-21', dueTime: 'morning' })).toBe(true);
    expect(hasLiveReminder({ ...base, dueDate: '2026-10-21' })).toBe(false);
    expect(hasLiveReminder({ ...base, dueTime: '09:00' })).toBe(false);
    expect(
      hasLiveReminder({
        ...base,
        plannedOn: '2026-10-21',
        reminders: [{ kind: 'dayBefore', at: '18:00' }],
      }),
    ).toBe(true);
  });

  it('offers to remind again in an hour, tonight while it’s ahead, and tomorrow morning', () => {
    const at4 = snoozeOptions(new Date(2026, 9, 21, 16, 10));
    expect(at4.map((o) => [o.id, o.at])).toEqual([
      ['hour', new Date(2026, 9, 21, 17, 10)],
      ['tonight', new Date(2026, 9, 21, 19, 0)],
      ['tomorrow', new Date(2026, 9, 22, 8, 0)],
    ]);
    expect(at4[1]!.label).toBe('Tonight, 7:00 PM');
    expect(snoozeOptions(new Date(2026, 9, 21, 18, 30)).map((o) => o.id)).toEqual([
      'hour',
      'tomorrow',
    ]);
  });

  it('adds a snooze, keeping the standing ones and dropping snoozes gone by', () => {
    const now = new Date(2026, 9, 21, 16, 0);
    const past: TaskReminder = { kind: 'once', at: new Date(2026, 9, 21, 9, 0).toISOString() };
    const at = new Date(2026, 9, 21, 19, 0);
    expect(withSnooze({ reminderEnabled: true }, at, now)).toEqual([
      lead(0),
      { kind: 'once', at: at.toISOString() },
    ]);
    expect(withSnooze({ reminderEnabled: true, reminders: [lead(15), past] }, at, now)).toEqual([
      lead(15),
      { kind: 'once', at: at.toISOString() },
    ]);
  });

  it('compares lists whatever their order', () => {
    expect(sameReminders([lead(0), lead(15)], [lead(15), lead(0)])).toBe(true);
    expect(sameReminders([lead(0)], [lead(15)])).toBe(false);
  });
});
