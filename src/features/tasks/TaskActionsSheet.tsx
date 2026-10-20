import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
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
 * undiscoverable and unusable with a mouse or keyboard — on web (the primary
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
  const theme = useTheme();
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
        <Row icon="open-outline" label="Open" onPress={run(onOpen)} />
        {recurring || isOccurrence ? (
          <Row
            icon="pause-outline"
            label="Skip or log…"
            tone={theme.colors.accent}
            onPress={run(onSkip)}
          />
        ) : (
          <Row icon="time-outline" label="Reschedule…" onPress={run(onReschedule)} />
        )}
        {/* A one-off can be planned into a day apart from its due date, or
            parked; a repeat is on its own days already. */}
        {!isOccurrence && onPlanToday && offersPlanToday(task, today) && (
          <Row
            icon="sunny-outline"
            label={isPlannedOn(task, today) ? 'Take it off today' : 'Plan for today'}
            onPress={run(onPlanToday)}
          />
        )}
        {!recurring && !isOccurrence && onSomeday && (
          <Row
            icon="file-tray-outline"
            label={task.someday ? 'Bring back from Someday' : 'Move to Someday'}
            onPress={run(onSomeday)}
          />
        )}
        <Row icon="create-outline" label="Edit" onPress={run(onEdit)} />
        <Row
          icon="trash-outline"
          label="Delete"
          tone={theme.colors.danger}
          onPress={run(onDelete)}
        />
      </View>
    </SheetOrModal>
  );
}

function Row({
  icon,
  label,
  tone,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  tone?: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const color = tone ?? theme.colors.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.row,
        { borderColor: theme.colors.border },
        pressed && { backgroundColor: theme.colors.backgroundDim },
      ]}
    >
      <Ionicons name={icon} size={20} color={color} />
      <Text variant="body" style={{ color }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['md+'],
    paddingVertical: spacing['md+'],
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
  },
});
