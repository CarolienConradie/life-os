/**
 * Reminder preference shape + defaults. A master switch gates everything; each
 * category can be toggled, and `adaptive` lets the engine learn check-in /
 * reflection times from when the user actually logs them.
 */
export interface ReminderPrefs {
  enabled: boolean; // master switch
  /**
   * One message a day, at `taskTime`: what's due and the day's routines. It
   * replaces the summary, each routine's own reminder, the check-in and the
   * reflection. Four of those a day, two of them in the same words every time,
   * taught the person to ignore them all. Reminders set by hand on a task or a
   * habit still come at their own time.
   */
  daily: boolean;
  adaptive: boolean; // learn times from behaviour
  /** What's due, at `taskTime`: in the daily message, or as a summary of its own. */
  tasks: boolean;
  taskTime: string; // 'HH:mm'
  /** The reminders set on tasks themselves, at each one's time. Its own
   *  switch: it used to go off with the summary. */
  taskReminders: boolean;
  habits: boolean; // global gate; each habit also has its own toggle/time
  routines: boolean;
  checkin: boolean;
  checkinTime: string;
  reflection: boolean;
  reflectionTime: string;
  /** A count on the app icon: habits still to do today, gone at zero. */
  badge: boolean;
  /**
   * When these were last changed, on any device. The account keeps a copy
   * (migration 0058) and the newer one wins at sign-in, so every device plans
   * the same reminders — which the push plan depends on: any of them may
   * upload it. Absent until the person first changes something.
   */
  updatedAt?: string;
}

export const DEFAULT_REMINDER_PREFS: ReminderPrefs = {
  enabled: false, // off until the user opts in (and grants permission)
  daily: true,
  adaptive: true,
  tasks: true,
  taskTime: '08:00',
  taskReminders: true,
  habits: true,
  routines: true,
  checkin: true,
  checkinTime: '20:00',
  reflection: true,
  reflectionTime: '21:00',
  badge: false, // a number on the icon is opt-in, never a default
};

export const REMINDER_TIME_PRESETS: string[] = [
  '06:30',
  '07:00',
  '08:00',
  '12:00',
  '18:00',
  '20:00',
  '21:00',
  '22:00',
];
