import React from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionRow } from '@/components/ActionRow';
import { SheetOrModal } from '@/components/SheetOrModal';
import { spacing } from '@/constants/theme';
import { useToday } from '@/store/todayStore';
import { isPlannedOn } from '@/utils';
import { isRecurring } from '@/utils/recurrence';

import { offersPlanToday } from './planSuggestions';
import type { SectionItem } from './taskViews';

interface TaskActionsSheetProps {
  /** The row the menu was opened for, or null when closed. */
  item: SectionItem | null;
  onClose: () => void;
  onOpen: (item: SectionItem) => void;
  onEdit: (item: SectionItem) => void;
  onDelete: (item: SectionItem) => void;
  onReschedule: (item: SectionItem) => void;
  onSkip: (item: SectionItem) => void;
  /** Plan a one-off for today, or take it off today's plan. */
  onPlanToday?: (item: SectionItem) => void;
  /** Park a one-off in Someday, or bring it back. */
  onSomeday?: (item: SectionItem) => void;
}

/**
 * The non-swipe path to a task's actions. Swipe gestures are fast on touch but
 * undiscoverable and unusable with a mouse or keyboard, on web (the primary
 * target) they left reschedule and skip unreachable. This surfaces the same
 * actions in a tappable/clickable sheet, choosing the right set for the row:
 * a one-time task reschedules; a recurring task (or a single occurrence) skips.
 */
export function TaskActionsSheet({
  item,
  onClose,
  onOpen,
  onEdit,
  onDelete,
  onReschedule,
  onSkip,
  onPlanToday,
  onSomeday,
}: TaskActionsSheetProps) {
  const today = useToday();
  if (!item) return null;

  const task = 'task' in item ? item.task : item;
  const isOccurrence = 'task' in item;
  const recurring = isRecurring(task.recurrence);

  const run = (fn: (item: SectionItem) => void) => () => {
    onClose();
    fn(item);
  };

  return (
    <SheetOrModal visible={!!item} onClose={onClose} title={task.title} scroll>
      <View style={styles.body}>
        <ActionRow icon="open-outline" label="Open" onPress={run(onOpen)} />
        {recurring || isOccurrence ? (
          <ActionRow icon="pause-outline" label="Skip or log…" onPress={run(onSkip)} />
        ) : (
          <ActionRow icon="time-outline" label="Reschedule…" onPress={run(onReschedule)} />
        )}
        {/* A one-off can be planned into a day apart from its due date, or
            parked; a repeat is on its own days already. */}
        {!isOccurrence && onPlanToday && offersPlanToday(task, today) && (
          <ActionRow
            icon="sunny-outline"
            label={isPlannedOn(task, today) ? 'Take it off today' : 'Plan for today'}
            onPress={run(onPlanToday)}
          />
        )}
        {!recurring && !isOccurrence && onSomeday && (
          <ActionRow
            icon="file-tray-outline"
            label={task.someday ? 'Bring back from Someday' : 'Move to Someday'}
            onPress={run(onSomeday)}
          />
        )}
        <ActionRow icon="create-outline" label="Edit" onPress={run(onEdit)} />
        <ActionRow icon="trash-outline" label="Delete" danger onPress={run(onDelete)} />
      </View>
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.sm },
});
