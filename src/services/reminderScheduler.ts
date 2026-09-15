import { type ReminderPrefs, ROUTINE_DEFAULT_TIME } from '@/constants/reminders';
import type { Habit, MoodCheckIn, Reflection, Routine, Task } from '@/types';
import { isDayPart } from '@/utils';

import { notifications } from './notifications';

/**
 * The scheduling engine. Given a snapshot of preferences + data, it reconciles
 * every reminder the app should have: per-habit, per-routine, and the daily
 * tasks / check-in / reflection nudges. Adaptive mode learns the check-in and
 * reflection times from when the user actually logs them.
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

/** Reminder time for a routine: its earliest step time block, else a default. */
export function routineTime(routine: Routine): string {
  const times = routine.steps
    .map((s) => s.timeBlock)
    .filter((t): t is string => !!t)
    .sort();
  // Custom routine types fall back to 09:00 (a neutral morning default).
  return (
    times[0] ?? ROUTINE_DEFAULT_TIME[routine.type as keyof typeof ROUTINE_DEFAULT_TIME] ?? '09:00'
  );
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

async function reconcile(s: ReminderSnapshot, superseded: () => boolean): Promise<void> {
  // Nothing to schedule with — and nothing to cancel — on the web app.
  if (!notifications.isSupported()) return;
  notifications.configure();
  const status = await notifications.getPermissionStatus();

  // Reconcile from a clean slate.
  await notifications.cancelAll();
  if (!s.prefs.enabled || status !== 'granted' || superseded()) return;
  await notifications.ensureAndroidChannel();

  const p = s.prefs;
  const jobs: (() => Promise<void>)[] = [];

  if (p.habits) {
    for (const h of s.habits) {
      if (h.archived || !h.reminderEnabled || !h.reminderTime) continue;
      // A day part ("Morning") schedules the habit loosely with no exact time
      // to fire a notification at.
      if (isDayPart(h.reminderTime)) continue;
      const { hour, minute } = parseTime(h.reminderTime);
      const content = {
        title: h.name,
        body:
          h.cadence === 'weekly'
            ? `Your weekly habit — ${h.targetPerPeriod}× this week.`
            : 'A gentle nudge to keep your streak alive.',
      };
      jobs.push(() =>
        h.cadence === 'weekly'
          ? notifications.scheduleWeekly(
              `habit-${h.id}`,
              h.reminderWeekday ?? 1,
              hour,
              minute,
              content,
            )
          : notifications.scheduleDaily(`habit-${h.id}`, hour, minute, content),
      );
    }
  }

  if (p.routines) {
    for (const r of s.routines) {
      if (!r.active || r.steps.length === 0) continue;
      const { hour, minute } = parseTime(routineTime(r));
      jobs.push(() =>
        notifications.scheduleDaily(`routine-${r.id}`, hour, minute, {
          title: r.name,
          body: 'Time for your routine — one step at a time.',
        }),
      );
    }
  }

  if (p.tasks) {
    const { hour, minute } = parseTime(p.taskTime);
    jobs.push(() =>
      notifications.scheduleDaily('tasks', hour, minute, {
        title: 'Today’s tasks',
        body: 'A quiet moment to plan what matters today.',
      }),
    );

    // Per-task one-off reminders: fire once at the exact due date+time when
    // the user has opted in. Skip completed tasks and anything without a
    // concrete time (a date alone isn't specific enough to nudge).
    const now = new Date();
    for (const t of s.tasks) {
      if (t.completed || !t.reminderEnabled || !t.dueDate || !t.dueTime) continue;
      if (isDayPart(t.dueTime)) continue;
      const { hour: h, minute: m } = parseTime(t.dueTime);
      const when = new Date(`${t.dueDate}T${pad(h)}:${pad(m)}:00`);
      if (Number.isNaN(when.getTime()) || when <= now) continue;
      jobs.push(() =>
        notifications.scheduleAt(`task-${t.id}`, when, {
          title: t.title,
          body: t.description || 'Task reminder',
        }),
      );
    }
  }

  if (p.checkin) {
    const { hour, minute } = parseTime(reminderScheduler.resolveCheckinTime(p, s.checkIns));
    jobs.push(() =>
      notifications.scheduleDaily('checkin', hour, minute, {
        title: 'Wellness check-in',
        body: 'How are you, really? Take a breath and notice.',
      }),
    );
  }

  if (p.reflection) {
    const { hour, minute } = parseTime(reminderScheduler.resolveReflectionTime(p, s.reflections));
    jobs.push(() =>
      notifications.scheduleDaily('reflection', hour, minute, {
        title: 'Daily reflection',
        body: 'Close the day with intention.',
      }),
    );
  }

  for (const job of jobs) {
    if (superseded()) return;
    await job();
  }
}
