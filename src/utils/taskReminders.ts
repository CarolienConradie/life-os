import type { ISODateString, Task, TaskReminder } from '@/types';

import { formatClock } from './date';
import { dayPartLabel, isDayPart, reminderClock } from './dayParts';

/**
 * A task's reminders (migration 0068): its own list, or — for a task from
 * before lists — the one `reminderEnabled` stood for, at the time.
 */
export function remindersOf(task: Pick<Task, 'reminders' | 'reminderEnabled'>): TaskReminder[] {
  // The switch still rules the standing ones: turned off on a client from
  // before lists, they stop; a snooze still comes.
  if (task.reminders) {
    return task.reminderEnabled ? task.reminders : task.reminders.filter((r) => r.kind === 'once');
  }
  return task.reminderEnabled ? [{ kind: 'before', minutes: 0 }] : [];
}

/** The standing ones: everything but a snooze. */
export const standingReminders = (reminders: TaskReminder[]) =>
  reminders.filter((r) => r.kind !== 'once');

/** The snoozes still to come. */
export function pendingSnoozes(reminders: TaskReminder[], now: Date): string[] {
  return reminders
    .filter((r): r is Extract<TaskReminder, { kind: 'once' }> => r.kind === 'once')
    .map((r) => r.at)
    .filter((at) => new Date(at).getTime() > now.getTime())
    .sort();
}

/**
 * How a task stores a set of reminders: `reminderEnabled` says whether it has
 * one, for a client from before 0068; `reminders` is written only when there's
 * more than "at the time" to say — so a task like that syncs before 0068, as
 * every task did.
 */
export function storedReminders(
  reminders: TaskReminder[],
): Pick<Task, 'reminderEnabled' | 'reminders'> {
  const standing = standingReminders(reminders);
  const plain =
    reminders.length === 0 ||
    (reminders.length === 1 && reminders[0]!.kind === 'before' && reminders[0]!.minutes === 0);
  return { reminderEnabled: standing.length > 0, reminders: plain ? undefined : reminders };
}

/**
 * The moment a standing reminder fires for an occurrence on `date`, as a local
 * "YYYY-MM-DDTHH:mm", or undefined when it can't: a lead time needs a time to
 * lead (a day part's is its start), the day before needs only its own.
 */
export function reminderMoment(
  reminder: TaskReminder,
  date: ISODateString,
  dueTime: string | undefined,
): Date | undefined {
  if (reminder.kind === 'once') return undefined;
  if (reminder.kind === 'dayBefore') {
    const d = new Date(`${date}T${reminder.at}:00`);
    d.setDate(d.getDate() - 1);
    return d;
  }
  const clock = reminderClock(dueTime);
  if (!clock) return undefined;
  const d = new Date(`${date}T${clock}:00`);
  d.setMinutes(d.getMinutes() - reminder.minutes);
  return d;
}

/** An instant's local clock time: "7:00 PM". */
export function localClock(at: string): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return formatClock(`${pad(d.getHours())}:${pad(d.getMinutes())}`);
}

/** "At the time", "15 min before", "1 hour before", "The day before at 6:00 PM". */
export function reminderWords(reminder: TaskReminder, dueTime?: string): string {
  if (reminder.kind === 'dayBefore') return `The day before at ${formatClock(reminder.at)}`;
  if (reminder.kind === 'once') return `Once, at ${localClock(reminder.at)}`;
  if (reminder.minutes === 0) {
    return isDayPart(dueTime)
      ? `At the start of the ${dayPartLabel(dueTime)!.toLowerCase()} (${formatClock(reminderClock(dueTime))})`
      : 'At the time';
  }
  return reminder.minutes % 60 === 0
    ? `${reminder.minutes / 60} hour${reminder.minutes === 60 ? '' : 's'} before`
    : `${reminder.minutes} min before`;
}

/** Whether a task has a standing reminder that can fire: a day to fire on,
 *  and a lead time with a time to lead or the day before. */
export function hasLiveReminder(
  task: Pick<
    Task,
    'reminders' | 'reminderEnabled' | 'dueTime' | 'dueDate' | 'plannedOn' | 'recurrence'
  >,
) {
  if (!task.dueDate && !task.plannedOn) return false;
  return standingReminders(remindersOf(task)).some(
    (r) => r.kind === 'dayBefore' || !!reminderClock(task.dueTime),
  );
}

export interface SnoozeOption {
  id: 'hour' | 'tonight' | 'tomorrow';
  label: string;
  at: Date;
}

/**
 * When a reminded task can come back (0068): in an hour; tonight at 19:00,
 * while that's still a while off; tomorrow at the morning's start.
 */
export function snoozeOptions(now: Date): SnoozeOption[] {
  const hour = new Date(now);
  hour.setSeconds(0, 0);
  hour.setMinutes(hour.getMinutes() + 60);
  const tonight = new Date(now);
  tonight.setHours(19, 0, 0, 0);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const [h, m] = reminderClock('morning')!.split(':').map(Number);
  tomorrow.setHours(h!, m!, 0, 0);
  const options: SnoozeOption[] = [{ id: 'hour', label: 'In 1 hour', at: hour }];
  // Not when tonight is within the hour anyway.
  if (tonight.getTime() - now.getTime() > 60 * 60_000) {
    options.push({
      id: 'tonight',
      label: `Tonight, ${localClock(tonight.toISOString())}`,
      at: tonight,
    });
  }
  options.push({
    id: 'tomorrow',
    label: `Tomorrow, ${localClock(tomorrow.toISOString())}`,
    at: tomorrow,
  });
  return options;
}

/** The task's reminders with a snooze added, and any gone by dropped. */
export function withSnooze(
  task: Pick<Task, 'reminders' | 'reminderEnabled'>,
  at: Date,
  now: Date,
): TaskReminder[] {
  const base = task.reminders ?? (task.reminderEnabled ? [{ kind: 'before', minutes: 0 }] : []);
  return [
    ...base.filter((r) => r.kind !== 'once' || new Date(r.at).getTime() > now.getTime()),
    { kind: 'once', at: at.toISOString() },
  ];
}

/** The same reminders, in whatever order. */
export function sameReminders(a: TaskReminder[], b: TaskReminder[]): boolean {
  const key = (list: TaskReminder[]) =>
    list
      .map((r) => JSON.stringify(r))
      .sort()
      .join('|');
  return key(a) === key(b);
}
