import type { DayPart } from '@/types';

import { formatClock } from './date.ts';

/**
 * Day-part time slots for tasks and habits. A task or habit can be scheduled to
 * a loose part of the day ("Morning", "Afternoon", "Evening") instead of an
 * exact clock time — useful when you only know *when* roughly, or don't want to
 * commit to a precise moment. The token is stored in the same `dueTime` /
 * `reminderTime` string field as an HH:mm value.
 */

export interface DayPartMeta {
  id: DayPart;
  label: string;
  /** Representative HH:mm used purely for ordering in the agenda / timeline. */
  time: string;
  /** When the part begins — where its reminder comes (0068). */
  start: string;
  icon: string; // Ionicons name
}

export const DAY_PARTS: DayPartMeta[] = [
  { id: 'morning', label: 'Morning', time: '09:00', start: '08:00', icon: 'sunny-outline' },
  {
    id: 'afternoon',
    label: 'Afternoon',
    time: '14:00',
    start: '14:00',
    icon: 'partly-sunny-outline',
  },
  { id: 'evening', label: 'Evening', time: '19:00', start: '18:00', icon: 'moon-outline' },
];

export function isDayPart(time?: string): time is DayPart {
  return time === 'morning' || time === 'afternoon' || time === 'evening';
}

export function dayPartLabel(time?: string): string | null {
  return isDayPart(time) ? (DAY_PARTS.find((d) => d.id === time)?.label ?? null) : null;
}

/** The clock time a task's time stands for when reminding: itself, or a day
 *  part's start. */
export function reminderClock(time?: string): string | undefined {
  if (!time) return undefined;
  return isDayPart(time) ? DAY_PARTS.find((d) => d.id === time)?.start : time;
}

/** Sort key for the agenda: a day part sorts by its representative time. */
export function timeSortKey(time?: string): string | undefined {
  if (!time) return undefined;
  if (isDayPart(time)) return DAY_PARTS.find((d) => d.id === time)?.time;
  return time;
}

/** Human label: "Morning" for a day part, else a 12h clock ("7:30 AM"). */
export function formatTimeLabel(time?: string): string {
  return dayPartLabel(time) ?? formatClock(time);
}
