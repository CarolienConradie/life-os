import {
  CYCLE_REMINDER_HOUR,
  CYCLE_REMINDER_LEAD_DAYS,
  type ReminderPrefs,
  ROUTINE_DEFAULT_TIME,
} from '@/constants/reminders';
import type { Habit, PeriodEntry, Reflection, Routine, Task, WellnessCheckIn } from '@/types';
import { addDays, cycleStatus, isDayPart } from '@/utils';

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
 */
export function learnedTime(items: { createdAt: string }[], fallback: string): string {
  if (items.length < 3) return fallback;
  const mins = items
    .slice(0, 21)
    .map((i) => {
      const d = new Date(i.createdAt);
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
  checkIns: WellnessCheckIn[];
  reflections: Reflection[];
  periods: PeriodEntry[];
  tasks: Task[];
}

export const reminderScheduler = {
  resolveCheckinTime(prefs: ReminderPrefs, checkIns: WellnessCheckIn[]): string {
    return prefs.adaptive ? learnedTime(checkIns, prefs.checkinTime) : prefs.checkinTime;
  },
  resolveReflectionTime(prefs: ReminderPrefs, reflections: Reflection[]): string {
    return prefs.adaptive ? learnedTime(reflections, prefs.reflectionTime) : prefs.reflectionTime;
  },

  async cancelAll() {
    await notifications.cancelAll();
  },

  async sync(s: ReminderSnapshot) {
    notifications.configure();
    const status = await notifications.getPermissionStatus();

    // Reconcile from a clean slate.
    await notifications.cancelAll();
    if (!s.prefs.enabled || status !== 'granted') return;
    await notifications.ensureAndroidChannel();

    const p = s.prefs;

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
        if (h.cadence === 'weekly') {
          await notifications.scheduleWeekly(
            `habit-${h.id}`,
            h.reminderWeekday ?? 1,
            hour,
            minute,
            content,
          );
        } else {
          await notifications.scheduleDaily(`habit-${h.id}`, hour, minute, content);
        }
      }
    }

    if (p.routines) {
      for (const r of s.routines) {
        if (!r.active || r.steps.length === 0) continue;
        const { hour, minute } = parseTime(routineTime(r));
        await notifications.scheduleDaily(`routine-${r.id}`, hour, minute, {
          title: r.name,
          body: 'Time for your routine — one step at a time.',
        });
      }
    }

    if (p.tasks) {
      const { hour, minute } = parseTime(p.taskTime);
      await notifications.scheduleDaily('tasks', hour, minute, {
        title: 'Today’s tasks',
        body: 'A quiet moment to plan what matters today.',
      });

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
        await notifications.scheduleAt(`task-${t.id}`, when, {
          title: t.title,
          body: t.description || 'Task reminder',
        });
      }
    }

    if (p.checkin) {
      const { hour, minute } = parseTime(this.resolveCheckinTime(p, s.checkIns));
      await notifications.scheduleDaily('checkin', hour, minute, {
        title: 'Wellness check-in',
        body: 'How are you, really? Take a breath and notice.',
      });
    }

    if (p.reflection) {
      const { hour, minute } = parseTime(this.resolveReflectionTime(p, s.reflections));
      await notifications.scheduleDaily('reflection', hour, minute, {
        title: 'Daily reflection',
        body: 'Close the day with intention.',
      });
    }

    if (p.cycle) {
      // One-shot heads-up a couple of days before the predicted period — only
      // once the cycle is confident enough to predict (≥2 logged cycles).
      const cs = cycleStatus(s.periods);
      if (cs.confident && cs.nextStart) {
        const remindOn = addDays(cs.nextStart, -CYCLE_REMINDER_LEAD_DAYS);
        const when = new Date(`${remindOn}T${pad(CYCLE_REMINDER_HOUR)}:00:00`);
        await notifications.scheduleAt('cycle-period', when, {
          title: 'Period heads-up',
          body: `Your period is likely in about ${CYCLE_REMINDER_LEAD_DAYS} days — a moment to prepare.`,
        });
      }
    }
  },
};
