import type { RoutineType } from '@/types';

/**
 * Reminder preference shape + defaults. A master switch gates everything; each
 * category can be toggled, and `adaptive` lets the engine learn check-in /
 * reflection times from when the user actually logs them.
 */
export interface ReminderPrefs {
  enabled: boolean; // master switch
  adaptive: boolean; // learn times from behaviour
  tasks: boolean;
  taskTime: string; // 'HH:mm'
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
  adaptive: true,
  tasks: true,
  taskTime: '08:00',
  habits: true,
  routines: true,
  checkin: true,
  checkinTime: '20:00',
  reflection: true,
  reflectionTime: '21:00',
  badge: false, // a number on the icon is opt-in, never a default
};

/** Fallback reminder time per routine context when no step has a time block. */
export const ROUTINE_DEFAULT_TIME: Record<RoutineType, string> = {
  morning: '07:30',
  workday: '09:00',
  evening: '18:30',
  weekend: '09:30',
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
