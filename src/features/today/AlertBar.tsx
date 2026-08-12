import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { useTheme } from '@/hooks/useTheme';
import { selectTodayMorning, useMorningStore } from '@/store/morningStore';
import { selectTodayReflection, useReflectionStore } from '@/store/reflectionStore';
import { selectRitualSkipped, useRitualSkipStore } from '@/store/ritualSkipStore';
import { selectOverdue, useTasksStore } from '@/store/tasksStore';
import { useTimeOfDay } from '@/store/todayStore';

interface AlertBarProps {
  today: string;
  onViewTasks: () => void;
  onViewMorning: () => void;
  onViewReflection: () => void;
  onSkipRitual: (kind: 'morning' | 'evening', date: string) => void;
}

interface Alert {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone: string;
  title: string;
  subtitle: string;
  viewLabel: string;
  onView: () => void;
  dismissLabel: string;
  onDismiss: () => void;
}

/**
 * Slim, dismissible notification bar for the dashboard. Surfaces the single most
 * urgent thing the user should know — overdue tasks first, then the morning
 * ritual, then the evening reflection — with a one-tap "View" and a "Dismiss".
 * Ritual dismissals go through the per-day skip store (persisted); the overdue
 * task alert re-arms the next day.
 */
export function AlertBar({
  today,
  onViewTasks,
  onViewMorning,
  onViewReflection,
  onSkipRitual,
}: AlertBarProps) {
  const theme = useTheme();
  const [tasksDismissedFor, setTasksDismissedFor] = useState<string | null>(null);
  useEffect(() => setTasksDismissedFor(null), [today]);

  const overdueCount = useTasksStore(selectOverdue).length;
  const morningDone = !!useMorningStore(selectTodayMorning);
  const reflectionDone = !!useReflectionStore(selectTodayReflection);
  const morningSkipped = useRitualSkipStore(selectRitualSkipped('morning', today));
  const eveningSkipped = useRitualSkipStore(selectRitualSkipped('evening', today));
  // Closing the day is the *last* prompt of the day: hold it back until evening
  // (18:00) rather than nagging from the moment the morning ritual is done.
  // Subscribed, not read once, so the bar appears at the boundary without a
  // reload. Matches EveningReflectionCard's gate.
  const timeSlot = useTimeOfDay();
  const isEvening = timeSlot === 'evening' || timeSlot === 'night';

  let alert: Alert | null = null;

  if (overdueCount > 0 && tasksDismissedFor !== today) {
    alert = {
      id: 'overdue',
      icon: 'alert-circle-outline',
      tone: theme.colors.danger,
      title: overdueCount === 1 ? '1 task is overdue' : `${overdueCount} tasks overdue`,
      subtitle: 'They\u2019re still waiting for you.',
      viewLabel: 'View',
      onView: onViewTasks,
      dismissLabel: 'Dismiss',
      onDismiss: () => setTasksDismissedFor(today),
    };
  } else if (!morningDone && !morningSkipped) {
    alert = {
      id: 'morning',
      icon: 'partly-sunny-outline',
      tone: theme.colors.accentDeep,
      title: 'Start your morning',
      subtitle: 'Gratitude, affirmation, intention.',
      viewLabel: 'Start',
      onView: onViewMorning,
      dismissLabel: 'Skip',
      onDismiss: () => onSkipRitual('morning', today),
    };
  } else if (isEvening && !reflectionDone && !eveningSkipped) {
    alert = {
      id: 'evening',
      icon: 'moon-outline',
      tone: theme.colors.warning,
      title: 'Close your day',
      subtitle: 'Reflect on how today went.',
      viewLabel: 'Start',
      onView: onViewReflection,
      dismissLabel: 'Skip',
      onDismiss: () => onSkipRitual('evening', today),
    };
  }

  if (!alert) return null;

  return (
    <View
      style={[styles.bar, { backgroundColor: alert.tone + '14', borderColor: alert.tone + '44' }]}
      accessibilityRole="alert"
    >
      <View style={[styles.icon, { backgroundColor: alert.tone + '22' }]}>
        <Ionicons name={alert.icon} size={15} color={alert.tone} />
      </View>
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {alert.title}
        </Text>
        <Text variant="caption" color="textMuted" numberOfLines={1}>
          {alert.subtitle}
        </Text>
      </View>
      <View style={styles.actions}>
        <Pressable
          onPress={alert.onView}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={alert.viewLabel}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: alert.tone + '26' },
            pressed && { opacity: 0.7 },
          ]}
        >
          <Text variant="caption" style={{ color: alert.tone, fontWeight: '700' }}>
            {alert.viewLabel}
          </Text>
        </Pressable>
        <Pressable
          onPress={alert.onDismiss}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={alert.dismissLabel}
          style={({ pressed }) => [pressed && { opacity: 0.6 }]}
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
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 20,
  },
  icon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  action: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
});
