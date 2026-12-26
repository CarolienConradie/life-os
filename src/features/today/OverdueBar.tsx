import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { catchUpWithUndo, planCatchUp } from '@/features/tasks/catchUp';
import { useTheme } from '@/hooks/useTheme';
import { selectOverdue, useTasksStore } from '@/store/tasksStore';

interface OverdueBarProps {
  today: string;
  onViewTasks: () => void;
}

/**
 * The one message at the top of Today: tasks are overdue, and a way to deal with
 * all of them at once. Renders nothing when none are, or once dismissed for the
 * day.
 *
 * Four more used to stand here, asking for a check-in in the morning, at midday
 * and in the evening, and about a blank yesterday. They were mostly waved away,
 * like the notifications before them, and after a few days off they pushed the
 * day itself off a phone's screen. Check in is under Quick actions, for whenever
 * it is wanted.
 */
export function OverdueBar({ today, onViewTasks }: OverdueBarProps) {
  const theme = useTheme();
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const overdue = useTasksStore(selectOverdue);

  if (overdue.length === 0 || dismissedFor === today) return null;

  // Two days away left ten tasks to move one by one, and the repeating ones
  // could not be moved together at all. One action: the overdue tasks
  // themselves head Up next, just below. View is for the ones Catch up leaves
  // alone.
  const catchUp = planCatchUp(overdue, today);
  const one = overdue.length === 1;
  const tone = theme.colors.danger;
  const action = catchUp ? 'Catch up' : 'View';

  return (
    <View
      style={[styles.bar, { backgroundColor: tone + '14', borderColor: tone + '44' }]}
      accessibilityRole="alert"
    >
      <View style={[styles.icon, { backgroundColor: tone + '22' }]}>
        <Ionicons name="alert-circle-outline" size={15} color={tone} />
      </View>
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {one ? '1 task is overdue' : `${overdue.length} tasks overdue`}
        </Text>
        {/* Two lines: what Catch up will do has to be readable on a phone. */}
        <Text variant="caption" color="textMuted" numberOfLines={2}>
          {catchUp?.asks ?? `${one ? 'It’s' : 'They’re'} still waiting for you.`}
        </Text>
      </View>
      <View style={styles.actions}>
        <Pressable
          onPress={catchUp ? () => void catchUpWithUndo(catchUp) : onViewTasks}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={action}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: tone + '26' },
            pressed && { opacity: 0.7 },
          ]}
        >
          <Text variant="caption" style={{ fontWeight: '700' }}>
            {action}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setDismissedFor(today)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          style={({ pressed }) => [styles.dismiss, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="close-outline" size={16} color={theme.colors.textMuted} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingHorizontal: spacing['md+'],
    paddingVertical: spacing['sm+'],
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.xl,
  },
  icon: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: spacing['2xs'] },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  action: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing['xs+'],
    borderRadius: radius.full,
  },
  dismiss: { minWidth: 28, minHeight: 28, alignItems: 'center', justifyContent: 'center' },
});
