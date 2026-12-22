import type { ReminderPrefs } from '@/constants/reminders';
import type { Habit, ISODateString, MoodCheckIn, Reflection, Routine, Task } from '@/types';
import {
  addDays,
  bucketTasksForDay,
  dayAmount,
  formatTimeLabel,
  isDayPart,
  isMeasured,
  isPausedOn,
  isPeriodComplete,
  isRecurring,
  isRoutineScheduledOn,
  isScheduledOn,
  isSpanCadence,
  isTaskOpenOn,
  logForDate,
  occursOn,
  openCount,
  pendingSnoozes,
  periodCompletions,
  progressLabel,
  reminderMoment,
  remindersOf,
  reminderWords,
  requiredStepsFor,
  resolveOccurrence,
  routineDayState,
  routinePlannedTime,
  skipOn,
  spanProgress,
  spanWord,
  standingReminders,
  taskAsOn,
  toISODate,
} from '@/utils';

import { notifications } from './notifications';

/**
 * The scheduling engine. Given a snapshot of preferences + data, it reconciles
 * every reminder the app should have: the ones set by hand on tasks and habits,
 * and either one message a day or, with that off, a reminder per routine and
 * the daily tasks / check-in / reflection nudges. Adaptive mode learns the
 * check-in and reflection times from when the user actually logs them.
 *
 * Reconciliation is "cancel all, then reschedule the desired set" — simple and
 * always correct (this app owns every scheduled notification).
 */

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function parseTime(t: string): { hour: number; minute: number } {
  const [h, m] = t.split(':');
  const hour = Number.parseInt(h ?? '9', 10);
  const minute = Number.parseInt(m ?? '0', 10);
  return { hour: Number.isNaN(hour) ? 9 : hour, minute: Number.isNaN(minute) ? 0 : minute };
}

/**
 * The user's typical time-of-day for an activity, learned from the timestamps
 * of recent entries (median, robust to outliers). Falls back to `fallback`
 * until there's enough history.
 *
 * Takes the timestamps rather than the records: the two callers name their
 * instant differently (`timestamp` on a mood check-in, `createdAt` on a
 * reflection), and a shared field name was the only thing tying this to one
 * record shape.
 */
export function learnedTime(timestamps: string[], fallback: string): string {
  if (timestamps.length < 3) return fallback;
  const mins = timestamps
    .slice(0, 21)
    .map((iso) => {
      const d = new Date(iso);
      return d.getHours() * 60 + d.getMinutes();
    })
    .filter((m) => Number.isFinite(m))
    .sort((a, b) => a - b);
  if (mins.length < 3) return fallback;
  const median = mins[Math.floor(mins.length / 2)]!;
  return `${pad(Math.floor(median / 60))}:${pad(median % 60)}`;
}

/** How far ahead habit reminders are laid down. The set is rebuilt whenever a
 *  habit or a preference changes and on the first open of each new day
 *  (`useReminderSync`), so a week is ample — and a person who hasn't opened
 *  the app in a week stops being nudged, which is the right way for a
 *  reminder to fail. */
export const HABIT_REMINDER_DAYS = 7;

/** iOS keeps at most 64 pending notifications per app. Habits get the nearest
 *  forty; routines, tasks, the check-in and the reflection share the rest. */
export const HABIT_REMINDER_CAP = 40;

export interface PlannedReminder {
  id: string;
  when: Date;
  title: string;
  body: string;
  /** Where a tap opens, when not Today. */
  url?: string;
}

/** Where a routine's reminder opens: its player, not Today. Read back by
 *  `reminderLink`. */
export function routineReminderUrl(routineId: string): string {
  return `/?routine=${encodeURIComponent(routineId)}`;
}

/** The day's steps the run asks for, its length, and the short ways through:
 *  essentials and Plan B. */
function routineDayShape(routine: Routine, routines: Routine[], date: ISODateString) {
  // That day's steps the run asks for: one on other days, or optional, isn't.
  const steps = requiredStepsFor(routine, date);
  const sum = (list: Routine['steps']) => list.reduce((t, s) => t + (s.durationMinutes ?? 0), 0);
  const essential = steps.filter((s) => s.essential);
  const essentialMinutes =
    essential.length > 0 && essential.length < steps.length ? sum(essential) : 0;
  const backup = routine.backupRoutineId
    ? routines.find((r) => r.active && r.id === routine.backupRoutineId)
    : undefined;
  const shorter = [
    essentialMinutes > 0 ? `essentials take ${essentialMinutes} min` : null,
    backup ? backup.name : null,
  ].filter((x): x is string => !!x);
  return { n: steps.length, minutes: routine.durationMinutes || sum(steps), shorter };
}

const capitalised = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

/** "6 steps, about 63 min. Short on time? Essentials take 18 min, or Ten-minute
 *  reset." — the short ways through, named where the nudge is read. */
function routineReminderBody(routine: Routine, routines: Routine[], date: ISODateString): string {
  const { n, minutes, shorter } = routineDayShape(routine, routines, date);
  const lead = `${n} ${n === 1 ? 'step' : 'steps'}${minutes > 0 ? `, about ${minutes} min` : ''}.`;
  if (shorter.length === 0) return lead;
  return `${lead} Short on time? ${capitalised(shorter.join(', or '))}.`;
}

/** The nudge after the start: "Not started yet. Essentials take 18 min, or
 *  Ten-minute reset." A fact and the ways through; never "you're late". */
function routineFollowUpBody(routine: Routine, routines: Routine[], date: ISODateString): string {
  const { minutes, shorter } = routineDayShape(routine, routines, date);
  if (shorter.length > 0) return `Not started yet. ${capitalised(shorter.join(', or '))}.`;
  return minutes > 0 ? `Not started yet. It takes about ${minutes} min.` : 'Not started yet.';
}

/**
 * Every routine reminder that should fire in the next week, nearest first.
 *
 * One-off reminders on the routine's own days, the way habits have them. A
 * routine used to be one repeating daily alarm: it fired at the weekend for a
 * Monday–Friday routine, after the morning had been swapped for its Plan B, and
 * at a time of its own (`routineTime`, with a second table of type defaults)
 * rather than the time the day plans and measures the routine against. Now the
 * time is `routinePlannedTime`, the one every other surface reads, and today's
 * reminder is left out as soon as the routine is under way or settled —
 * started, finished, skipped, swapped or stopped.
 *
 * A routine with no planned time — a custom type whose steps carry no times —
 * has nothing to fire at, and is not given an invented one.
 */
export function routineReminderPlan(
  routines: Routine[],
  now: Date = new Date(),
): PlannedReminder[] {
  const today = toISODate(now);
  const planned: PlannedReminder[] = [];
  for (const r of routines) {
    if (!r.active || r.steps.length === 0) continue;
    // Off for this routine alone; the account switch covers them all.
    if (r.reminder && !r.reminder.enabled) continue;
    for (let i = 0; i < HABIT_REMINDER_DAYS; i += 1) {
      const date = addDays(today, i);
      if (!isRoutineScheduledOn(r, date)) continue;
      // The plan of that day: a step on some days only changes its length, and
      // so the start a done-by works back to.
      const time = routinePlannedTime(r, date);
      if (!time) continue;
      const { hour, minute } = parseTime(time);
      if (date === today && routineDayState(r, routines, today).status !== 'notStarted') continue;
      const start = new Date(`${date}T${pad(hour)}:${pad(minute)}:00`);
      if (Number.isNaN(start.getTime())) continue;
      // Its own settings (0063): a lead time before the start, and an opt-in
      // nudge after it. Starting the routine rebuilds the plan, and today's
      // nudge goes with the reminder — the line above.
      const lead = r.reminder?.leadMinutes ?? 0;
      const when = new Date(start.getTime() - lead * 60_000);
      if (when > now) {
        planned.push({
          id: `routine-${r.id}-${date}`,
          when,
          title: lead > 0 ? `${r.name} in ${lead} min` : r.name,
          body: routineReminderBody(r, routines, date),
          url: routineReminderUrl(r.id),
        });
      }
      const followUp = r.reminder?.followUpMinutes;
      if (followUp) {
        const nudgeAt = new Date(start.getTime() + followUp * 60_000);
        if (nudgeAt > now) {
          planned.push({
            id: `routine-nudge-${r.id}-${date}`,
            when: nudgeAt,
            title: r.name,
            body: routineFollowUpBody(r, routines, date),
            url: routineReminderUrl(r.id),
          });
        }
      }
    }
  }
  return planned.sort((a, b) => a.when.getTime() - b.when.getTime());
}

/**
 * Every habit reminder that should fire in the next week, nearest first.
 *
 * One-off reminders on the dates a habit is due, rather than one repeating
 * alarm per habit. The repeating alarm could only say "every day" or "every
 * Monday", so a Monday–Wednesday–Friday habit nudged seven days a week — and
 * it could not know the habit was already done, so it nudged after that too.
 * Here a date is laid down only if the habit's own schedule calls for it, and
 * today's is left out once the habit is done or a skip is recorded.
 *
 * A habit with a target across a span has no due day to fire on. A weekly one
 * fires on its chosen weekday, as it always has. One per month or per stretch
 * of days fires only near the end of a span still short of its target — when
 * the days left are no more than twice what is still needed — so "twice a
 * month" is not a nudge on thirty days.
 *
 * Pure, and the single answer to "what should fire when" for habits: the
 * native scheduler reads it now, and a web-push sender would read the same
 * function rather than fork it.
 */
export function habitReminderPlan(habits: Habit[], now: Date = new Date()): PlannedReminder[] {
  const today = toISODate(now);
  const planned: PlannedReminder[] = [];
  for (const h of habits) {
    if (h.archived || h.kind === 'quit' || !h.reminderEnabled || !h.reminderTime) continue;
    // A day part ("Morning") places the habit loosely, with no moment to fire.
    if (isDayPart(h.reminderTime)) continue;
    const { hour, minute } = parseTime(h.reminderTime);
    const target = Math.max(1, h.targetPerPeriod);
    const unit = h.unit ? ` ${h.unit}` : '';
    for (let i = 0; i < HABIT_REMINDER_DAYS; i += 1) {
      const date = addDays(today, i);
      const weekly = h.cadence === 'weekly';
      const span = isSpanCadence(h.cadence) ? spanProgress(h, date, date) : null;
      const onItsDay = weekly
        ? new Date(`${date}T00:00:00`).getDay() === (h.reminderWeekday ?? 1)
        : span
          ? span.daysLeft !== null && span.daysLeft <= 2 * (span.target - span.done)
          : isScheduledOn(h, date);
      // Paused: not due, so not reminded — weekly habits too, whose reminder
      // goes by weekday rather than by the schedule check.
      if (!onItsDay || isPausedOn(h, date)) continue;
      // Done, or set aside on purpose: nothing to nudge about.
      if (isPeriodComplete(h, date) || skipOn(h, date)) continue;
      const when = new Date(`${date}T${pad(hour)}:${pad(minute)}:00`);
      if (Number.isNaN(when.getTime()) || when <= now) continue;
      const done = periodCompletions(h, date);
      const amount = isMeasured(h) ? dayAmount(h, date) : 0;
      planned.push({
        id: `habit-${h.id}-${date}`,
        when,
        title: h.name,
        body: weekly
          ? `${target - done} more${unit} this week.`
          : span
            ? `${span.target - span.done} more${unit} ${spanWord(h)}, ${span.daysLeft} ${span.daysLeft === 1 ? 'day' : 'days'} left.`
            : isMeasured(h)
              ? amount > 0
                ? `${progressLabel(amount, h.measure)} so far.`
                : 'When you’re ready.'
              : target > 1
                ? `${done} of ${target}${unit} so far.`
                : 'When you’re ready.',
      });
    }
  }
  return planned.sort((a, b) => a.when.getTime() - b.when.getTime()).slice(0, HABIT_REMINDER_CAP);
}

/** Where a task's reminder opens: the task, not Today. Read back by
 *  `reminderLink`. */
export function taskReminderUrl(taskId: string): string {
  return `/?task=${encodeURIComponent(taskId)}`;
}

/**
 * Whether `task` has an occurrence still owed on `date`, as far as can be known
 * ahead of the day: one-offs due then, and a repeat's occurrences from its next
 * due date on, minus any decided ahead.
 */
function owedOn(task: Task, date: ISODateString): boolean {
  if (task.completed) return false;
  // A one-off is on its due day, and on the day it's planned for (0065).
  if (!isRecurring(task.recurrence)) return task.dueDate === date || task.plannedOn === date;
  if (!task.dueDate || logForDate(task, date)) return false;
  return occursOn(task, date);
}

/** The one day a one-off's own reminder is for: the day it's planned, while
 *  that's still ahead, else its due date — once, not on both. */
function reminderDayOf(task: Task, today: ISODateString): ISODateString | undefined {
  return task.plannedOn && task.plannedOn >= today ? task.plannedOn : task.dueDate;
}

/**
 * Every task reminder that should fire in the next week, nearest first: one
 * per occurrence, at that occurrence's own time.
 *
 * The id carries the date, as habits' and routines' do. It didn't, and the
 * server sends an id only once (`replace_push_plan` ignores an id it already
 * holds, and keeps a sent one for two days) — so once a repeating task's
 * reminder had gone, the next occurrence's was dropped, and a one-off moved
 * after its reminder fired was never reminded again.
 *
 * A week ahead rather than the next occurrence only, so a daily reminder no
 * longer depends on the app being opened to plan the next one. A loose time of
 * day ("Morning") has no moment to fire at.
 */
export function taskReminderPlan(tasks: Task[], now: Date = new Date()): PlannedReminder[] {
  const today = toISODate(now);
  const planned: PlannedReminder[] = [];
  for (const t of tasks) {
    if (t.completed) continue;
    const reminders = remindersOf(t);
    if (reminders.length === 0) continue;
    // A snooze (0068): once, at the moment asked for.
    for (const at of pendingSnoozes(reminders, now)) {
      planned.push({
        id: `task-${t.id}-once-${at}`,
        when: new Date(at),
        title: t.title,
        body: 'You asked to be reminded.',
        url: taskReminderUrl(t.id),
      });
    }
    const standing = standingReminders(reminders);
    if (standing.length === 0) continue;
    const once = isRecurring(t.recurrence) ? undefined : reminderDayOf(t, today);
    for (let i = 0; i < HABIT_REMINDER_DAYS; i += 1) {
      const date = addDays(today, i);
      if (isRecurring(t.recurrence) ? !owedOn(t, date) : date !== once) continue;
      // Done or set aside today, whichever way it was recorded: nothing to nudge.
      if (date === today && !isTaskOpenOn(t, today)) continue;
      // The occurrence as it reads that day: moved to 18:00, it fires at 18:00.
      const occurrence = resolveOccurrence(t, date);
      for (const reminder of standing) {
        // A day part reminds at its start; a lead time before it (0068).
        const when = reminderMoment(reminder, date, occurrence.dueTime);
        if (!when || Number.isNaN(when.getTime()) || when <= now) continue;
        const dayBefore = reminder.kind === 'dayBefore';
        planned.push({
          // At the time keeps the id it always had, so a reminder already
          // planned isn't sent twice; the others say which they are.
          id:
            reminder.kind === 'before' && reminder.minutes === 0
              ? `task-${t.id}-${date}`
              : dayBefore
                ? `task-${t.id}-${date}-eve`
                : `task-${t.id}-${date}-m${reminder.kind === 'before' ? reminder.minutes : 0}`,
          when,
          title: occurrence.title,
          body: dayBefore
            ? `Tomorrow${
                !occurrence.dueTime
                  ? ''
                  : isDayPart(occurrence.dueTime)
                    ? ` ${formatTimeLabel(occurrence.dueTime).toLowerCase()}`
                    : ` at ${formatTimeLabel(occurrence.dueTime)}`
              }.`
            : reminder.kind === 'before' && reminder.minutes > 0
              ? `In ${reminderWords(reminder).replace(' before', '')}.`
              : occurrence.description || 'When you’re ready.',
          url: taskReminderUrl(t.id),
        });
      }
    }
  }
  return planned.sort((a, b) => a.when.getTime() - b.when.getTime());
}

/** "Water the plants, Review project proposal and 2 more" — enough to know
 *  what the day holds without opening it. */
function namesOf(tasks: Task[]): string {
  const titles = tasks.map((t) => t.title.trim()).filter(Boolean);
  if (titles.length <= 2) return titles.join(' and ');
  return `${titles.slice(0, 2).join(', ')} and ${titles.length - 2} more`;
}

/**
 * The daily summary, as one dated reminder per day of the coming week: what is
 * due that day, named. Quiet on a day with nothing due, and today's goes once
 * today's list is done.
 *
 * It used to be one repeating "A quiet moment to plan what matters today",
 * every day — on empty days, on finished ones — and a repeating notification
 * cannot know either. A day ahead can only count what is due on it; today also
 * counts what is still waiting from earlier.
 */
export function taskDigestPlan(
  tasks: Task[],
  time: string,
  now: Date = new Date(),
): PlannedReminder[] {
  return eachDayAt(time, now).flatMap(({ date, when }) => {
    const body = tasksDueLine(tasks, date, toISODate(now));
    return body ? [{ id: `tasks-${date}`, when, title: 'Today’s tasks', body }] : [];
  });
}

/** Each day of the coming week that `time` is still ahead on. */
function eachDayAt(time: string, now: Date): { date: ISODateString; when: Date }[] {
  const today = toISODate(now);
  const { hour, minute } = parseTime(time);
  return Array.from({ length: HABIT_REMINDER_DAYS }, (_, i) => {
    const date = addDays(today, i);
    return { date, when: new Date(`${date}T${pad(hour)}:${pad(minute)}:00`) };
  }).filter(({ when }) => !Number.isNaN(when.getTime()) && when > now);
}

/** "3 tasks, 1 from earlier: Water the plants, Call Sam and 1 more.", or null
 *  on a day with nothing due. */
function tasksDueLine(tasks: Task[], date: ISODateString, today: ISODateString): string | null {
  const due =
    date === today
      ? bucketTasksForDay(tasks, today).open.map((t) => taskAsOn(t, today))
      : tasks.filter((t) => owedOn(t, date)).map((t) => resolveOccurrence(t, date));
  if (due.length === 0) return null;
  // Waiting from earlier first, then by time: the order the day reads in.
  const ordered = [...due].sort(
    (a, b) =>
      (a.dueDate ?? date).localeCompare(b.dueDate ?? date) ||
      (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99'),
  );
  const earlier = ordered.filter((t) => !!t.dueDate && t.dueDate < date).length;
  const count = `${ordered.length} ${ordered.length === 1 ? 'task' : 'tasks'}`;
  return `${count}${earlier > 0 ? `, ${earlier} from earlier` : ''}: ${namesOf(ordered)}.`;
}

/** "Routines: Morning flow 7:05 AM, Wind-down 9:00 PM.", or null on a day with
 *  none. One already started, finished or skipped today is left out, and so is
 *  one whose own reminder is off. */
function routinesLine(
  routines: Routine[],
  date: ISODateString,
  today: ISODateString,
): string | null {
  const onTheDay = routines
    .filter(
      (r) =>
        r.active &&
        r.steps.length > 0 &&
        r.reminder?.enabled !== false &&
        isRoutineScheduledOn(r, date) &&
        (date !== today || routineDayState(r, routines, today).status === 'notStarted'),
    )
    .map((r) => ({ name: r.name.trim(), time: routinePlannedTime(r, date) }))
    .sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
  if (onTheDay.length === 0) return null;
  const names = onTheDay.map((r) => (r.time ? `${r.name} ${formatTimeLabel(r.time)}` : r.name));
  return `${names.length === 1 ? 'Routine' : 'Routines'}: ${names.join(', ')}.`;
}

/**
 * The one message a day (`ReminderPrefs.daily`): what's due, then the day's
 * routines. A day with neither has no message. The date is in the id, so a day
 * whose message has gone out never gets a second one, whatever changes after.
 */
export function dailyMessagePlan(
  s: Pick<ReminderSnapshot, 'prefs' | 'tasks' | 'routines'>,
  now: Date = new Date(),
): PlannedReminder[] {
  const today = toISODate(now);
  return eachDayAt(s.prefs.taskTime, now).flatMap(({ date, when }) => {
    const body = [
      s.prefs.tasks ? tasksDueLine(s.tasks, date, today) : null,
      s.prefs.routines ? routinesLine(s.routines, date, today) : null,
    ]
      .filter((line): line is string => !!line)
      .join(' ');
    return body ? [{ id: `today-${date}`, when, title: 'Today', body }] : [];
  });
}

export interface ReminderSnapshot {
  prefs: ReminderPrefs;
  habits: Habit[];
  routines: Routine[];
  checkIns: MoodCheckIn[];
  reflections: Reflection[];
  tasks: Task[];
}

export const reminderScheduler = {
  resolveCheckinTime(prefs: ReminderPrefs, checkIns: MoodCheckIn[]): string {
    return prefs.adaptive
      ? learnedTime(
          checkIns.map((c) => c.timestamp),
          prefs.checkinTime,
        )
      : prefs.checkinTime;
  },
  resolveReflectionTime(prefs: ReminderPrefs, reflections: Reflection[]): string {
    return prefs.adaptive
      ? learnedTime(
          reflections.map((r) => r.createdAt),
          prefs.reflectionTime,
        )
      : prefs.reflectionTime;
  },

  async cancelAll() {
    await notifications.cancelAll();
  },

  /**
   * Reconcile scheduled reminders with a snapshot.
   *
   * Runs one at a time. Each run cancels everything and then schedules its set
   * one native call at a time, so two overlapping runs used to interleave: the
   * newer run's cancel landed mid-way through the older one, which then kept
   * scheduling from its stale snapshot — a reminder switched off could stay on.
   * Now a run waits for the previous one, and a run that a newer snapshot has
   * superseded stops at its next step; the newer run starts from a clean slate.
   */
  sync(s: ReminderSnapshot): Promise<void> {
    const mine = ++latestSync;
    const superseded = () => mine !== latestSync;
    const run = syncing.then(() => (superseded() ? undefined : reconcile(s, superseded)));
    syncing = run.catch(() => {});
    return run;
  },
};

let latestSync = 0;
let syncing: Promise<void> = Promise.resolve();

/**
 * One reminder the app should have, as either platform can lay it down: an
 * instant, or a time every day. Built by `reminderPlan`, the single answer to
 * "what should fire when" — the phone's local notifications read it, and so
 * does the web push plan (`pushPlan`), so the two cannot disagree.
 */
export type PlanItem =
  | { kind: 'at'; id: string; when: Date; title: string; body: string; url?: string }
  | {
      kind: 'daily';
      id: string;
      hour: number;
      minute: number;
      title: string;
      body: string;
      /** Days already handled — today's check-in made, a routine done. A
       *  repeating local notification cannot skip a day; a dated push can. */
      skip: ISODateString[];
    };

export function reminderPlan(s: ReminderSnapshot, now: Date = new Date()): PlanItem[] {
  const p = s.prefs;
  if (!p.enabled) return [];
  const today = toISODate(now);
  const items: PlanItem[] = [];

  if (p.habits) {
    for (const r of habitReminderPlan(s.habits, now)) items.push({ kind: 'at', ...r });
  }

  // The daily summary and the reminders set on tasks are two switches: turning
  // the summary off used to silence every task's own reminder with it.
  if (p.taskReminders !== false) {
    for (const r of taskReminderPlan(s.tasks, now)) items.push({ kind: 'at', ...r });
  }

  // One message a day stands in for everything below it.
  if (p.daily) {
    for (const r of dailyMessagePlan(s, now)) items.push({ kind: 'at', ...r });
    return items;
  }

  if (p.routines) {
    for (const r of routineReminderPlan(s.routines, now)) items.push({ kind: 'at', ...r });
  }

  if (p.tasks) {
    for (const r of taskDigestPlan(s.tasks, p.taskTime, now)) items.push({ kind: 'at', ...r });
  }

  if (p.checkin) {
    const { hour, minute } = parseTime(reminderScheduler.resolveCheckinTime(p, s.checkIns));
    items.push({
      kind: 'daily',
      id: 'checkin',
      hour,
      minute,
      title: 'Daily check-in',
      body: 'How are you, really? Take a breath and notice.',
      skip: s.checkIns.some((c) => c.date === today) ? [today] : [],
    });
  }

  if (p.reflection) {
    const { hour, minute } = parseTime(reminderScheduler.resolveReflectionTime(p, s.reflections));
    items.push({
      kind: 'daily',
      id: 'reflection',
      hour,
      minute,
      title: 'Daily reflection',
      body: 'Close the day with intention.',
      skip: s.reflections.some((r) => r.date === today) ? [today] : [],
    });
  }

  return items;
}

export interface PushReminder {
  id: string;
  fire_at: string;
  title: string;
  body: string;
  url: string;
  /** With the badge on: habits still to do on its day, as of now — so a
   *  morning's first reminder resets the icon from last night's count. */
  badge?: number;
}

/**
 * The plan as the push server takes it: every reminder in the next week as an
 * instant, nearest first. A daily one becomes one per day, its handled days
 * left out; its id carries the date, so a reminder already sent is never sent
 * again when the plan is uploaded afresh.
 */
export function pushPlan(s: ReminderSnapshot, now: Date = new Date()): PushReminder[] {
  const today = toISODate(now);
  const horizon = new Date(now.getTime() + HABIT_REMINDER_DAYS * 86_400_000);
  const out: PushReminder[] = [];
  const badgeOn = new Map<ISODateString, number>();
  const badgeFor = (date: ISODateString) => {
    if (!badgeOn.has(date)) badgeOn.set(date, openCount(s.habits, date));
    return badgeOn.get(date)!;
  };
  const add = (id: string, when: Date, title: string, body: string, url = '/') => {
    if (Number.isNaN(when.getTime()) || when <= now || when > horizon) return;
    out.push({
      id,
      fire_at: when.toISOString(),
      title,
      body,
      url,
      ...(s.prefs.badge && { badge: badgeFor(toISODate(when)) }),
    });
  };
  for (const item of reminderPlan(s, now)) {
    if (item.kind === 'at') {
      add(item.id, item.when, item.title, item.body, item.url);
      continue;
    }
    for (let i = 0; i < HABIT_REMINDER_DAYS; i += 1) {
      const date = addDays(today, i);
      if (item.skip.includes(date)) continue;
      const when = new Date(`${date}T${pad(item.hour)}:${pad(item.minute)}:00`);
      add(`${item.id}-${date}`, when, item.title, item.body);
    }
  }
  return out.sort((a, b) => a.fire_at.localeCompare(b.fire_at)).slice(0, PUSH_PLAN_CAP);
}

/** What the server accepts in one plan (migration 0058). */
export const PUSH_PLAN_CAP = 300;

/** What iOS keeps pending for one app. */
const NATIVE_PENDING_CAP = 64;

async function reconcile(s: ReminderSnapshot, superseded: () => boolean): Promise<void> {
  // Nothing to schedule with — and nothing to cancel — on the web app.
  if (!notifications.isSupported()) return;
  notifications.configure();
  const status = await notifications.getPermissionStatus();

  // Reconcile from a clean slate.
  await notifications.cancelAll();
  if (!s.prefs.enabled || status !== 'granted' || superseded()) return;
  await notifications.ensureAndroidChannel();

  // iOS holds at most 64 pending notifications and silently drops the rest.
  // Routines now take one per due day, as habits do, so keep the repeating
  // ones and the nearest dated ones up to that limit. The set is rebuilt every
  // day, so the furthest are laid down as they come within reach.
  const plan = reminderPlan(s);
  const daily = plan.filter((i) => i.kind === 'daily');
  const dated = plan
    .filter((i): i is Extract<PlanItem, { kind: 'at' }> => i.kind === 'at')
    .sort((a, b) => a.when.getTime() - b.when.getTime())
    .slice(0, Math.max(0, NATIVE_PENDING_CAP - daily.length));
  for (const item of [...daily, ...dated]) {
    if (superseded()) return;
    const content = { title: item.title, body: item.body };
    if (item.kind === 'at') await notifications.scheduleAt(item.id, item.when, content);
    else await notifications.scheduleDaily(item.id, item.hour, item.minute, content);
  }
}
