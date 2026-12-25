import { PRIORITY_BY_ID, repeatLabel, ruleLabel } from '@/constants/tasks';
import { dayHeading, formatDuration, formatTimeLabel, type ParsedQuickTask, ruleOf } from '@/utils';

interface CategoryLike {
  id: string;
  label: string;
}

/**
 * What the palette's typed capture will create, in words and in the order a
 * task reads: "Tomorrow", "9:00 AM", "Work", "High priority".
 *
 * The palette created whatever its parser read, and showed only the raw text,
 * so "submit monthly report" became "submit report", due Monday, before anyone
 * could see it.
 *
 * A repeat on chosen days carries its own start, so it says no date of its own.
 */
export function captureReadings(parsed: ParsedQuickTask, categories: CategoryLike[]): string[] {
  const readings: string[] = [];
  if (parsed.dueDate && parsed.matched.date) readings.push(dayHeading(parsed.dueDate));
  if (parsed.dueTime) readings.push(formatTimeLabel(parsed.dueTime));
  if (parsed.recurrence) {
    const repeat = { ...parsed, recurrence: parsed.recurrence };
    const rule = ruleOf(repeat);
    // "Weekly on Thu": "Thu" by itself read as this Thursday, once.
    readings.push(rule ? ruleLabel(rule) : repeatLabel(repeat));
  }
  if (parsed.category) {
    readings.push(categories.find((c) => c.id === parsed.category)?.label ?? parsed.category);
  }
  if (parsed.tags?.length) readings.push(parsed.tags.map((t) => `#${t}`).join(' '));
  if (parsed.priority && parsed.priority !== 'none') {
    readings.push(`${PRIORITY_BY_ID[parsed.priority].label} priority`);
  }
  if (parsed.estimateMinutes) readings.push(formatDuration(parsed.estimateMinutes));
  return readings;
}
