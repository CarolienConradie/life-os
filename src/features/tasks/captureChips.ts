import type Ionicons from '@expo/vector-icons/Ionicons';

import { PRIORITY_BY_ID, repeatLabel } from '@/constants/tasks';
import {
  dayHeading,
  formatDuration,
  formatTimeLabel,
  type ParsedQuickTask,
  type QuickField,
} from '@/utils';

/** One reading of a captured line, as a chip under it. */
export interface CaptureChip {
  field: QuickField;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}

interface CategoryLike {
  id: string;
  label: string;
}

/**
 * What a capture will create, one chip per reading — "Tomorrow · 9:00 AM ·
 * Work · High" — in the order a task reads.
 *
 * The palette created whatever its parser read, and showed only the raw text,
 * so "submit monthly report" became "submit report", due Monday, before anyone
 * could see it. A mis-reading you can see is one tap to undo.
 *
 * A repeat on chosen days carries its own start; it gets no date chip of its
 * own, since turning that off would leave a repeat with nowhere to begin.
 */
export function captureChips(parsed: ParsedQuickTask, categories: CategoryLike[]): CaptureChip[] {
  const chips: CaptureChip[] = [];
  const { matched } = parsed;
  if (parsed.dueDate && matched.date) {
    chips.push({ field: 'date', label: dayHeading(parsed.dueDate), icon: 'calendar-outline' });
  }
  if (parsed.dueTime) {
    chips.push({ field: 'time', label: formatTimeLabel(parsed.dueTime), icon: 'time-outline' });
  }
  if (parsed.recurrence) {
    chips.push({
      field: 'recurrence',
      label: repeatLabel({
        recurrence: parsed.recurrence,
        recurrenceDays: parsed.recurrenceDays,
        recurrenceRule: parsed.recurrenceRule,
      }),
      icon: 'repeat',
    });
  }
  if (parsed.category) {
    const label = categories.find((c) => c.id === parsed.category)?.label ?? parsed.category;
    chips.push({ field: 'category', label, icon: 'pricetag-outline' });
  }
  if (parsed.tags?.length) {
    chips.push({
      field: 'tags',
      label: parsed.tags.map((t) => `#${t}`).join(' '),
      icon: 'pricetags-outline',
    });
  }
  if (parsed.priority && parsed.priority !== 'none') {
    chips.push({
      field: 'priority',
      label: `${PRIORITY_BY_ID[parsed.priority].label} priority`,
      icon: 'flag-outline',
    });
  }
  if (parsed.estimateMinutes) {
    chips.push({
      field: 'estimate',
      label: formatDuration(parsed.estimateMinutes),
      icon: 'hourglass-outline',
    });
  }
  return chips;
}
