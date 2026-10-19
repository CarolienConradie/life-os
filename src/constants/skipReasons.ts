import type { HabitSkipReason } from '@/types';

/**
 * Why something was skipped — the same closed list for a habit and a routine.
 *
 * The reasons on offer, in the order a person reaches for them. Optional, and
 * never preselected: a default reason would be the one the app chose, recorded
 * as though the person had. "Forgot" and "Chose not to" sit next to each other
 * on purpose — they are the pair the skip record most needs to tell apart, and
 * the one a free-text note never could.
 */
export const SKIP_REASONS: { value: HabitSkipReason; label: string }[] = [
  { value: 'ill', label: 'Ill' },
  { value: 'travelling', label: 'Travelling' },
  { value: 'no_time', label: 'No time' },
  { value: 'forgot', label: 'Forgot' },
  { value: 'chose_not_to', label: 'Chose not to' },
  { value: 'other', label: 'Other' },
];

export const SKIP_REASON_LABEL: Record<HabitSkipReason, string> = Object.fromEntries(
  SKIP_REASONS.map((r) => [r.value, r.label]),
) as Record<HabitSkipReason, string>;

export function isSkipReason(value: unknown): value is HabitSkipReason {
  return SKIP_REASONS.some((r) => r.value === value);
}
