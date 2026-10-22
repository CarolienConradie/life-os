import type { ISODateString, TimeOfDay } from '@/types';

/** Local-timezone ISO date (YYYY-MM-DD), avoiding UTC off-by-one. */
export function toISODate(date: Date = new Date()): ISODateString {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * The local calendar day an ISO timestamp falls on.
 *
 * Timestamps are stored in UTC (`toISOString()`), so their first ten characters
 * are the *UTC* day. Compared with a local date that files anything done after
 * local midnight under yesterday east of UTC — 00:00–02:00 in South Africa —
 * and anything done in the evening under tomorrow west of it. Use this, never
 * `timestamp.slice(0, 10)` or `timestamp.startsWith(date)`.
 */
export function localDayOf(timestamp: string): ISODateString {
  return toISODate(new Date(timestamp));
}

/**
 * Best-effort IANA zone for the device.
 *
 * Undefined rather than a guess when the platform can't report one: a
 * fabricated timezone is worse than a missing one, because it reads as a
 * measurement.
 */
export function localTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

export function todayISO(): ISODateString {
  return toISODate(new Date());
}

export function yesterdayISO(): ISODateString {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return toISODate(d);
}

export function isToday(date?: ISODateString | null): boolean {
  return !!date && date === todayISO();
}

export function isPast(date?: ISODateString | null): boolean {
  return !!date && date < todayISO();
}

export function addDays(date: ISODateString, days: number): ISODateString {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function daysBetween(a: ISODateString, b: ISODateString): number {
  const da = new Date(`${a}T00:00:00`).getTime();
  const db = new Date(`${b}T00:00:00`).getTime();
  return Math.round((db - da) / 86_400_000);
}

/** Friendly relative label for a due date. */
export function relativeDay(date?: ISODateString | null): string {
  if (!date) return '';
  const diff = daysBetween(todayISO(), date);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff < 0) return `${Math.abs(diff)}d overdue`;
  if (diff < 7) return `In ${diff}d`;
  return formatDate(date);
}

/**
 * Formats a date that has already happened — a completion, a log entry.
 *
 * `relativeDay` is a *due-date* formatter: it says "16d overdue" because being
 * late is meaningful for work you still owe. Applied to a completion date that
 * reads "Done 16d overdue", which is nonsense — the thing is finished, it can't
 * be late. This says how long ago instead.
 */
export function pastDay(date?: ISODateString | null): string {
  if (!date) return '';
  const diff = daysBetween(todayISO(), date);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff < 0 && diff > -7) return `${Math.abs(diff)}d ago`;
  return formatDate(date);
}

export function formatDate(date: ISODateString): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function formatLongDate(date: Date = new Date()): string {
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

/** Short weekday label, e.g. "Mon". */
export function shortWeekday(date: ISODateString): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' });
}

/** Day of month as a number, e.g. 1–31. */
export function dayOfMonth(date: ISODateString): number {
  return new Date(`${date}T00:00:00`).getDate();
}

export function isWeekend(date: ISODateString): boolean {
  const day = new Date(`${date}T00:00:00`).getDay();
  return day === 0 || day === 6;
}

/**
 * A human heading for a due date used in grouped agendas:
 * "Today", "Tomorrow", weekday name within a week, else a short date.
 */
export function dayHeading(date: ISODateString): string {
  const diff = daysBetween(todayISO(), date);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff > 1 && diff < 7) {
    return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long' });
  }
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

/** A relative day mid-sentence: "yesterday", "in 7d", "2d ago"; a date
 *  stays "Oct 27" rather than becoming "oct 27". */
export function midSentence(label: string): string {
  return /^(Today|Tomorrow|Yesterday|In )/.test(label)
    ? `${label.charAt(0).toLowerCase()}${label.slice(1)}`
    : label;
}

/** A day mid-sentence: "today", "tomorrow", "Saturday", "Wednesday, Oct 28".
 *  `relativeDay` names a due date ("In 3d", "2d overdue"), which reads wrong
 *  in "Skipped for …" or "Only …". */
export function dayInWords(date: ISODateString): string {
  const heading = dayHeading(date);
  return heading === 'Today' || heading === 'Tomorrow' ? heading.toLowerCase() : heading;
}

/** Format a 'HH:mm' (24h) string as a friendly 12h label, e.g. "7:30 AM". */
export function formatClock(time?: string): string {
  if (!time) return '';
  const [h, m] = time.split(':');
  const hour = Number.parseInt(h ?? '0', 10);
  const minute = m ?? '00';
  if (Number.isNaN(hour)) return '';
  const period = hour >= 12 ? 'PM' : 'AM';
  const display = hour % 12 === 0 ? 12 : hour % 12;
  return `${display}:${minute} ${period}`;
}

/** Compact human duration, e.g. 90 → "1h 30m", 45 → "45m", 120 → "2h". */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

export function getTimeOfDay(date: Date = new Date()): TimeOfDay {
  const h = date.getHours();
  if (h < 11) return 'morning';
  if (h < 14) return 'midday';
  if (h < 18) return 'afternoon';
  if (h < 21) return 'evening';
  return 'night';
}

export function greeting(date: Date = new Date()): string {
  const slot = getTimeOfDay(date);
  switch (slot) {
    case 'morning':
      return 'Good morning';
    case 'midday':
    case 'afternoon':
      return 'Good afternoon';
    default:
      return 'Good evening';
  }
}
