import type { RoutineReminder } from '@/types';

/**
 * A routine's own reminder settings (migration 0063): on or off, how long before
 * its start, and an opt-in nudge after the start if it hasn't been started.
 * None set is the default — on, at the start, no nudge — always under the
 * account's routine-reminder switch in Settings.
 */

/** "At the start", or this many minutes before it. */
export const REMINDER_LEAD_OPTIONS = [0, 5, 10, 15] as const;

/** The nudge if it hasn't started, this many minutes after the start. */
export const REMINDER_FOLLOW_UP_OPTIONS = [10, 15, 30] as const;

const whole = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined;

/** A stored reminder read back, or undefined. Anything malformed falls back to
 *  the default rather than switching a reminder off by accident. */
export function parseRoutineReminder(value: unknown): RoutineReminder | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const o = value as Record<string, unknown>;
  const followUp = whole(o.followUpMinutes, 1, 240);
  return {
    enabled: o.enabled !== false,
    leadMinutes: whole(o.leadMinutes, 0, 120) ?? 0,
    ...(followUp !== undefined && { followUpMinutes: followUp }),
  };
}

/** Same settings, so an edit that leaves them alone doesn't write them. */
export function sameReminder(a?: RoutineReminder, b?: RoutineReminder): boolean {
  return (
    (a?.enabled ?? true) === (b?.enabled ?? true) &&
    (a?.leadMinutes ?? 0) === (b?.leadMinutes ?? 0) &&
    (a?.followUpMinutes ?? 0) === (b?.followUpMinutes ?? 0)
  );
}

/** "At the start · a nudge 15 min after if not started", "Off". */
export function describeReminder(reminder?: RoutineReminder): string {
  if (reminder && !reminder.enabled) return 'Off';
  const lead = reminder?.leadMinutes ? `${reminder.leadMinutes} min before` : 'At the start';
  const nudge = reminder?.followUpMinutes
    ? ` · a nudge ${reminder.followUpMinutes} min after if not started`
    : '';
  return `${lead}${nudge}`;
}
