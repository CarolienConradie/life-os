import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { ProgressBar } from '@/components/ProgressBar';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useGoalsStore } from '@/store/goalsStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMorningStore } from '@/store/morningStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { useValuesStore } from '@/store/valuesStore';
import { useWellnessStore } from '@/store/wellnessStore';

export type SetupTarget =
  'values' | 'habits' | 'tasks' | 'routines' | 'morning' | 'wellness' | 'goals';

interface Step {
  target: SetupTarget;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  desc: string;
  done: boolean;
}

/**
 * The first-week arc. A gentle, ordered setup guide that gives the empty app
 * direction and a feeling of momentum — the antidote to cold-start emptiness.
 * Self-dismisses once every step is done (or when the user dismisses it), so it
 * never nags a settled user.
 */
export function GettingStartedCard({ onNavigate }: { onNavigate: (t: SetupTarget) => void }) {
  const theme = useTheme();

  // Call both store hooks unconditionally — combining with && inline would
  // short-circuit the second hook and break the Rules of Hooks.
  const tasksLoaded = useTasksStore((s) => s.loaded);
  const valuesLoaded = useValuesStore((s) => s.loaded);
  const ready = tasksLoaded && valuesLoaded;
  const dismissed = useSettingsStore((s) => s.gettingStartedDismissed);
  const setSetting = useSettingsStore((s) => s.set);

  const hasValues = useValuesStore((s) => s.values.length > 0);
  const hasHabits = useHabitsStore((s) => s.habits.length > 0);
  const hasTasks = useTasksStore((s) => s.tasks.length > 0);
  const hasRoutines = useRoutinesStore((s) => s.routines.length > 0);
  const hasMorning = useMorningStore((s) => s.entries.length > 0);
  const hasCheckin = useWellnessStore((s) => s.checkIns.length > 0);
  const hasGoals = useGoalsStore((s) => s.goals.length > 0);

  const steps: Step[] = [
    {
      target: 'values',
      icon: 'compass-outline',
      label: 'Define your values',
      desc: 'The foundation everything ladders up to',
      done: hasValues,
    },
    {
      target: 'habits',
      icon: 'repeat-outline',
      label: 'Create your first habit',
      desc: 'One small thing, done consistently',
      done: hasHabits,
    },
    {
      target: 'tasks',
      icon: 'checkmark-circle-outline',
      label: 'Capture a task',
      desc: 'Get it out of your head',
      done: hasTasks,
    },
    {
      target: 'morning',
      icon: 'partly-sunny-outline',
      label: 'Try the morning mindset',
      desc: 'Gratitude, an affirmation, an intention',
      done: hasMorning,
    },
    {
      target: 'wellness',
      icon: 'pulse-outline',
      label: 'Log how you feel',
      desc: 'A quick wellness check-in',
      done: hasCheckin,
    },
    {
      target: 'routines',
      icon: 'time-outline',
      label: 'Build a routine',
      desc: 'Anchor your morning or evening',
      done: hasRoutines,
    },
    {
      target: 'goals',
      icon: 'flag-outline',
      label: 'Set a goal',
      desc: 'Something you’re working toward',
      done: hasGoals,
    },
  ];

  const doneCount = steps.filter((s) => s.done).length;
  const allDone = doneCount === steps.length;

  if (!ready || dismissed || allDone) return null;

  const nextSteps = steps.filter((s) => !s.done).slice(0, 3);

  return (
    <Card padding={18} style={styles.wrap}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">Getting started</Text>
          <Text variant="caption" color="textMuted">
            A gentle first week — one step at a time.
          </Text>
        </View>
        <IconButton
          icon="close"
          tone="soft"
          size={16}
          accessibilityLabel="Dismiss getting started"
          onPress={() => setSetting({ gettingStartedDismissed: true })}
        />
      </View>

      <View style={styles.progress}>
        <ProgressBar progress={doneCount / steps.length} />
        <Text variant="caption" color="textFaint" style={styles.count}>
          {doneCount}/{steps.length}
        </Text>
      </View>

      <View style={styles.steps}>
        {nextSteps.map((step) => (
          <Pressable
            key={step.target}
            onPress={() => onNavigate(step.target)}
            style={({ pressed }) => [styles.step, pressed && { opacity: 0.7 }]}
          >
            <View style={[styles.stepIcon, { backgroundColor: theme.colors.accentSoft }]}>
              <Ionicons name={step.icon} size={17} color={theme.colors.accentDeep} />
            </View>
            <View style={styles.stepText}>
              <Text variant="bodyStrong">{step.label}</Text>
              <Text variant="caption" color="textMuted" numberOfLines={1}>
                {step.desc}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.xl },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    marginBottom: spacing['md+'],
  },
  progress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    marginBottom: spacing['md+'],
  },
  count: { width: 30, textAlign: 'right' },
  steps: { gap: spacing.xs },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing['sm+'],
  },
  stepIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { flex: 1, gap: spacing['2xs'] },
});
