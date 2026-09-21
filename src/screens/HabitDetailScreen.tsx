import Ionicons from '@expo/vector-icons/Ionicons';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { ProgressRing } from '@/components/ProgressRing';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { formatReminderTime, HABIT_CATEGORY_BY_ID, WEEKDAYS } from '@/constants/habits';
import { radius, spacing } from '@/constants/theme';
import { HabitComposer, HabitHeatmap } from '@/features';
import { useGraceStreak } from '@/hooks/useGraceStreak';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useHabitsStore } from '@/store/habitsStore';
import { useUndoStore } from '@/store/undoStore';
import {
  animateLayout,
  completeDaysInWeek,
  completionRate,
  confirmDialog,
  haptic,
  longestStreak,
  periodCompletions,
  progressForPeriod,
  todayISO,
  totalCompletions,
} from '@/utils';

type DetailRoute = RouteProp<AppStackParamList, 'HabitDetail'>;

export function HabitDetailScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const route = useRoute<DetailRoute>();
  const { habitId } = route.params;

  const habit = useHabitsStore((s) => s.habits.find((h) => h.id === habitId) ?? null);
  const markComplete = useHabitsStore((s) => s.markComplete);
  const undoComplete = useHabitsStore((s) => s.undoComplete);
  const setReminder = useHabitsStore((s) => s.setReminder);
  const archive = useHabitsStore((s) => s.archive);
  const remove = useHabitsStore((s) => s.remove);
  const restore = useHabitsStore((s) => s.restore);
  const pushUndo = useUndoStore((s) => s.push);
  const streakOf = useGraceStreak();

  const [editing, setEditing] = useState(false);

  if (!habit) {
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
          This habit is no longer available.
        </Text>
      </Screen>
    );
  }

  const category = HABIT_CATEGORY_BY_ID[habit.category] ?? {
    label: habit.category,
    color: theme.colors.accent,
    icon: 'ellipse-outline',
    id: habit.category,
  };
  const accent = habit.color || category.color;
  const target = Math.max(1, habit.targetPerPeriod);
  const done = periodCompletions(habit, todayISO());
  const periodLabel = habit.cadence === 'weekly' ? 'this week' : 'today';
  const streakUnit = habit.cadence === 'weekly' ? 'wk' : 'd';
  const isDaily = habit.cadence === 'daily';
  const weekDays = completeDaysInWeek(habit);

  function onMark() {
    haptic.success();
    animateLayout();
    markComplete(habit!.id);
  }
  function onUndo() {
    if (done === 0) return;
    haptic.light();
    animateLayout();
    undoComplete(habit!.id);
  }

  function toggleReminder(enabled: boolean) {
    setReminder(habit!.id, {
      enabled,
      time: habit!.reminderTime ?? '08:00',
      weekday: habit!.reminderWeekday ?? 1,
    });
  }

  async function confirmArchive() {
    const ok = await confirmDialog({
      title: 'Archive habit',
      message: `Hide “${habit!.name}” from your active list?`,
      confirmLabel: 'Archive',
    });
    if (!ok) return;
    archive(habit!.id);
    navigation.goBack();
  }

  function confirmDelete() {
    const snapshot = habit!;
    void remove(snapshot.id);
    pushUndo(`Deleted "${snapshot.name}"`, () => {
      void restore(snapshot);
    });
    navigation.goBack();
  }

  const reminderSummary = habit.reminderEnabled
    ? habit.cadence === 'weekly'
      ? `${WEEKDAYS.find((d) => d.value === (habit.reminderWeekday ?? 1))?.label ?? 'Mon'} · ${formatReminderTime(habit.reminderTime)}`
      : `Daily · ${formatReminderTime(habit.reminderTime)}`
    : 'Off';

  return (
    <Screen scroll>
      {/* Header */}
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          onPress={() => navigation.goBack()}
          accessibilityLabel="Go back"
        />
        <IconButton
          icon="create-outline"
          tone="surface"
          size={18}
          onPress={() => setEditing(true)}
          accessibilityLabel="Edit habit"
        />
      </View>

      {/* Identity */}
      <View style={styles.identity}>
        <View style={[styles.icon, { backgroundColor: accent + '22' }]}>
          <Ionicons
            name={(habit.icon as keyof typeof Ionicons.glyphMap) ?? 'sparkles-outline'}
            size={26}
            color={accent}
          />
        </View>
        <Text variant="title" center>
          {habit.name}
        </Text>
        <Text variant="caption" color="textMuted" center>
          {category.label} · {habit.cadence === 'weekly' ? 'Weekly' : 'Daily'} · {target}× per{' '}
          {habit.cadence === 'weekly' ? 'week' : 'day'}
        </Text>
        {habit.description ? (
          <Text variant="body" color="textSecondary" center style={styles.description}>
            {habit.description}
          </Text>
        ) : null}
      </View>

      {/* Progress + mark/undo */}
      <Card padding={20} style={styles.progressCard}>
        <ProgressRing
          progress={progressForPeriod(habit)}
          size={108}
          strokeWidth={9}
          color={accent}
          label={`${done}/${target}`}
          caption={periodLabel}
        />
        <View style={styles.controls}>
          <IconButton
            icon="remove"
            tone="soft"
            onPress={onUndo}
            accessibilityLabel="Undo one completion"
          />
          <Button
            label={done >= target ? 'Completed' : 'Mark complete'}
            icon={done >= target ? 'checkmark' : 'add'}
            onPress={onMark}
            fullWidth={false}
            size="md"
            variant={done >= target ? 'secondary' : 'primary'}
          />
          <IconButton
            icon="add"
            tone="soft"
            onPress={onMark}
            accessibilityLabel="Add one completion"
          />
        </View>
      </Card>

      {/* Streak stats */}
      <View style={styles.statRow}>
        <Stat
          label="Current"
          value={`${streakOf(habit)}${streakUnit}`}
          icon="flame-outline"
          tone={accent}
        />
        <Stat
          label="Longest"
          value={`${longestStreak(habit)}${streakUnit}`}
          icon="trophy-outline"
          tone={theme.colors.warning}
        />
        {isDaily ? (
          <Stat
            label="This week"
            value={`${weekDays}/7`}
            icon="calendar-outline"
            tone={theme.colors.info}
          />
        ) : (
          <Stat
            label="Total"
            value={`${totalCompletions(habit)}`}
            icon="checkmark-done-outline"
            tone={theme.colors.info}
          />
        )}
        <Stat
          label="Last 30"
          value={`${Math.round(completionRate(habit, 30) * 100)}%`}
          icon="trending-up-outline"
          tone={theme.colors.success}
        />
      </View>

      {isDaily && (
        <View style={styles.graceNote}>
          <Ionicons name="leaf-outline" size={13} color={theme.colors.textMuted} />
          <Text variant="caption" color="textMuted" style={{ flex: 1 }}>
            Streaks forgive a rest day — only two missed days in a row break one.
          </Text>
        </View>
      )}

      {/* History heatmap */}
      <View style={styles.section}>
        <Text variant="label" color="textMuted" style={styles.sectionLabel}>
          Completion history
        </Text>
        <Card padding={16}>
          <HabitHeatmap habit={habit} />
        </Card>
      </View>

      {/* Reminder */}
      <View style={styles.section}>
        <Text variant="label" color="textMuted" style={styles.sectionLabel}>
          Reminder
        </Text>
        <Card padding={16}>
          <View style={styles.reminderRow}>
            <View style={[styles.reminderIcon, { backgroundColor: theme.colors.backgroundDim }]}>
              <Ionicons name="notifications-outline" size={18} color={theme.colors.textSecondary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">Reminder</Text>
              <Text variant="caption" color="textMuted">
                {reminderSummary}
              </Text>
            </View>
            <Switch
              value={habit.reminderEnabled}
              onValueChange={toggleReminder}
              trackColor={{ true: theme.colors.accent, false: theme.colors.border }}
              thumbColor={theme.colors.surface}
            />
          </View>
          {habit.reminderEnabled && (
            <Button
              label="Edit reminder time"
              variant="ghost"
              size="sm"
              onPress={() => setEditing(true)}
              style={{ marginTop: spacing.sm }}
            />
          )}
        </Card>
      </View>

      {/* Management */}
      <View style={styles.manage}>
        <Button
          label="Edit habit"
          variant="secondary"
          icon="create-outline"
          onPress={() => setEditing(true)}
        />
        <View style={styles.manageRow}>
          <View style={{ flex: 1 }}>
            <Button label="Archive" variant="ghost" size="md" onPress={confirmArchive} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Delete" variant="danger" size="md" onPress={confirmDelete} />
          </View>
        </View>
      </View>

      <HabitComposer visible={editing} habit={habit} onClose={() => setEditing(false)} />
    </Screen>
  );
}

function Stat({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone: string;
}) {
  return (
    <Card padding={12} style={styles.stat}>
      <View style={[styles.statIcon, { backgroundColor: tone + '1A' }]}>
        <Ionicons name={icon} size={15} color={tone} />
      </View>
      <Text variant="subheading">{value}</Text>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
  },
  identity: {
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  description: { maxWidth: 300, marginTop: spacing.xs },
  progressCard: { alignItems: 'center', gap: spacing.xl },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing['md+'] },
  statRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  graceNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  stat: { flex: 1, gap: spacing.xs, alignItems: 'flex-start' },
  statIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing['2xs'],
  },
  section: { marginTop: spacing['2xl'], gap: spacing['sm+'] },
  sectionLabel: { marginLeft: spacing.xs },
  reminderRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  reminderIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manage: { marginTop: spacing['3xl'], gap: spacing['sm+'] },
  manageRow: { flexDirection: 'row', gap: spacing['sm+'] },
});
