import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { FadeInView } from '@/components/FadeInView';
import { Skeleton } from '@/components/Skeleton';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

export interface DashboardHeroProps {
  loaded: boolean;
  /** Unused after the §7 redesign — the giant ring was demoted. Kept in props
   *  for API stability while callers migrate. */
  dayProgress?: number;
  tasksCompleted: number;
  tasksDue: number;
  habitsCompleted: number;
  habitsTarget: number;
  onPressTasks?: () => void;
  onPressHabits?: () => void;
}

/**
 * Compact two-pill stat row (Tasks / Habits). Replaces the previous 92-point
 * progress ring so Up Next can own the top of Today. Each pill is a small info
 * tile with a numeric value, a caption, and a hairline progress bar — never
 * louder than the queue above it.
 */
export const DashboardHero = memo(function DashboardHero({
  loaded,
  tasksCompleted,
  tasksDue,
  habitsCompleted,
  habitsTarget,
  onPressTasks,
  onPressHabits,
}: DashboardHeroProps) {
  const theme = useTheme();

  if (!loaded) {
    return (
      <View style={styles.row}>
        <Skeleton width="32%" height={64} radius={14} />
        <Skeleton width="32%" height={64} radius={14} />
      </View>
    );
  }

  const tasksTotal = tasksCompleted + tasksDue;
  const tasksRatio = tasksTotal > 0 ? tasksCompleted / tasksTotal : tasksCompleted > 0 ? 1 : 0;
  const habitsRatio = habitsTarget > 0 ? habitsCompleted / habitsTarget : 0;

  return (
    <FadeInView delay={40}>
      <View style={styles.row}>
        <StatPill
          label="Tasks"
          value={tasksCompleted}
          denom={tasksTotal}
          ratio={tasksRatio}
          barColor={theme.colors.info}
          onPress={onPressTasks}
        />
        <StatPill
          label="Habits"
          value={habitsCompleted}
          denom={habitsTarget}
          ratio={habitsRatio}
          barColor={theme.colors.accent}
          onPress={onPressHabits}
        />
      </View>
    </FadeInView>
  );
});

const StatPill = memo(function StatPill({
  label,
  value,
  denom,
  ratio,
  barColor,
  onPress,
}: {
  label: string;
  value: number;
  denom: number;
  ratio: number;
  barColor: string;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const width = `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%` as const;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}: ${value} of ${denom}`}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
        },
        pressed && onPress ? { opacity: 0.75 } : null,
      ]}
    >
      <Text variant="label" color="textFaint" style={styles.label}>
        {label}
      </Text>
      <View style={styles.valueRow}>
        <Text variant="bodyStrong" style={{ color: theme.colors.text, letterSpacing: -0.2 }}>
          {value}
        </Text>
        <Text variant="caption" color="textFaint">
          /{denom}
        </Text>
      </View>
      <View style={[styles.bar, { backgroundColor: theme.colors.backgroundDim }]}>
        <View style={[styles.barFill, { width, backgroundColor: barColor }]} />
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  pill: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing['sm+'],
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: spacing.xs,
  },
  label: {
    fontSize: 10,
    letterSpacing: 1,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing['2xs'],
  },
  bar: {
    height: 3,
    borderRadius: 2,
    marginTop: spacing.xs,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 2,
  },
});
