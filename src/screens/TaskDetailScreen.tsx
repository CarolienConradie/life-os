import Ionicons from '@expo/vector-icons/Ionicons';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { CATEGORY_BY_ID, PRIORITY_BY_ID, recurrenceLabel } from '@/constants/tasks';
import { radius, spacing } from '@/constants/theme';
import { TaskComposer } from '@/features';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { useToday } from '@/store/todayStore';
import {
  dayInWords,
  formatTimeLabel,
  isRecurring,
  isTaskDoneOn,
  isTaskOpenOn,
  relativeDay,
  unresolvedCategoryLabel,
} from '@/utils';

type DetailRoute = RouteProp<AppStackParamList, 'TaskDetail'>;

export function TaskDetailScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const route = useRoute<DetailRoute>();
  const { taskId } = route.params;

  const task = useTasksStore((s) => s.tasks.find((t) => t.id === taskId) ?? null);
  const toggle = useTasksStore((s) => s.toggle);
  const customCats = useSettingsStore((s) => s.customTaskCategories);

  const [editing, setEditing] = useState(false);
  const today = useToday();

  if (!task) {
    return (
      <Screen>
        <View style={styles.header}>
          <IconButton
            icon="chevron-back"
            onPress={() => navigation.goBack()}
            accessibilityLabel="Go back"
          />
        </View>
        <Text variant="body" color="textMuted" center style={{ marginTop: spacing['5xl'] }}>
          This task is no longer available.
        </Text>
      </Screen>
    );
  }

  const category = CATEGORY_BY_ID[task.category] ??
    customCats.find((c) => c.id === task.category) ?? {
      label: unresolvedCategoryLabel(task.category),
      color: theme.colors.textMuted,
      icon: 'ellipse-outline',
    };
  const priority = PRIORITY_BY_ID[task.priority];
  // RECURRENCE_OPTIONS has no 'custom' entry (offered via a separate chip), so
  // guard against an undefined lookup for custom-repeat tasks.
  const repeatLabel = recurrenceLabel(task.recurrence, task.recurrenceDays);

  // What the one button does, said plainly. A repeating task is never
  // `completed`, so this offered "Mark complete" on one already done today —
  // and the tap un-ticked it.
  const action: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    variant: 'primary' | 'ghost';
  } = !isRecurring(task.recurrence)
    ? task.completed
      ? { label: 'Mark as not done', icon: 'arrow-undo-outline', variant: 'ghost' }
      : { label: 'Mark complete', icon: 'checkmark-outline', variant: 'primary' }
    : isTaskDoneOn(task, today)
      ? { label: 'Done today · Undo', icon: 'arrow-undo-outline', variant: 'ghost' }
      : isTaskOpenOn(task, today) || !task.dueDate
        ? { label: 'Mark complete', icon: 'checkmark-outline', variant: 'primary' }
        : // Nothing owed today: the tap does the next one early.
          {
            label: `Mark ${dayInWords(task.dueDate)}’s done`,
            icon: 'checkmark-outline',
            variant: 'ghost',
          };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          onPress={() => navigation.goBack()}
          accessibilityLabel="Go back"
        />
        <IconButton
          icon="create-outline"
          tone="soft"
          onPress={() => setEditing(true)}
          accessibilityLabel="Edit task"
        />
      </View>

      <View style={styles.titleBlock}>
        <View style={[styles.categoryDot, { backgroundColor: category.color }]} />
        <Text variant="title" style={styles.title}>
          {task.title}
        </Text>
      </View>

      {task.description ? (
        <Text variant="body" color="textSecondary" style={styles.description}>
          {task.description}
        </Text>
      ) : null}

      {/* Meta chips */}
      <View style={styles.metaRow}>
        <MetaChip icon="pricetag-outline" label={category.label} tone={category.color} />
        {task.priority !== 'none' && (
          <MetaChip
            icon="flag-outline"
            label={`${priority.label} priority`}
            tone={theme.colors[priority.tone]}
          />
        )}
        {task.dueDate && (
          <MetaChip
            icon="calendar-outline"
            label={
              relativeDay(task.dueDate) +
              (task.dueTime ? ` · ${formatTimeLabel(task.dueTime)}` : '')
            }
            tone={theme.colors.info}
          />
        )}
        {task.recurrence !== 'none' && (
          <MetaChip icon="repeat" label={repeatLabel} tone={theme.colors.accent} />
        )}
        {task.reminderEnabled && (
          <MetaChip icon="notifications-outline" label="Reminder on" tone={theme.colors.warning} />
        )}
      </View>

      <Button
        label={action.label}
        icon={action.icon}
        variant={action.variant}
        onPress={() => void toggle(task.id)}
        style={styles.completeBtn}
      />

      <TaskComposer visible={editing} task={task} onClose={() => setEditing(false)} />
    </Screen>
  );
}

function MetaChip({ icon, label, tone }: { icon: string; label: string; tone: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.chip, { backgroundColor: tone + '18', borderColor: theme.colors.border }]}>
      <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={13} color={tone} />
      <Text variant="caption" style={{ color: theme.colors.textSecondary }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
  },
  titleBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    marginTop: spacing.md,
  },
  categoryDot: { width: 10, height: 10, borderRadius: radius.full },
  title: { flex: 1 },
  description: { marginTop: spacing['sm+'] },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.lg },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing['sm+'],
    paddingVertical: spacing['xs+'],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  completeBtn: { marginTop: spacing.xl },
});
