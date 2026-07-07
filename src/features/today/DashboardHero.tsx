import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card } from '@/components/Card';
import { FadeInView } from '@/components/FadeInView';
import { ProgressRing } from '@/components/ProgressRing';
import { Skeleton } from '@/components/Skeleton';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

export interface DashboardHeroProps {
  loaded: boolean;
  dayProgress: number;
  tasksCompleted: number;
  tasksDue: number;
  habitsCompleted: number;
  habitsTarget: number;
  routinesCompleted: number;
  routinesActive: number;
  onPressTasks?: () => void;
  onPressHabits?: () => void;
  onPressRoutines?: () => void;
}

/**
 * Top-of-Dashboard progress hero: a single ring showing overall day progress
 * next to three tappable stats (tasks / habits / routines). Skeletonises while
 * the tasks store is still loading so the hero doesn't pop in.
 */
export const DashboardHero = memo(function DashboardHero({
  loaded,
  dayProgress,
  tasksCompleted,
  tasksDue,
  habitsCompleted,
  habitsTarget,
  routinesCompleted,
  routinesActive,
  onPressTasks,
  onPressHabits,
  onPressRoutines,
}: DashboardHeroProps) {
  const theme = useTheme();

  if (!loaded) {
    return (
      <Card padding={20} style={styles.hero}>
        <View style={styles.heroRow}>
          <Skeleton width={92} height={92} radius={46} />
          <View style={styles.heroStats}>
            <Skeleton width="78%" height={14} />
            <Skeleton width="60%" height={14} />
            <Skeleton width="70%" height={14} />
          </View>
        </View>
      </Card>
    );
  }

  return (
    <FadeInView style={styles.hero}>
      <Card padding={20}>
        <View style={styles.heroRow}>
          <ProgressRing
            progress={dayProgress}
            size={92}
            strokeWidth={8}
            label={`${Math.round(dayProgress * 100)}%`}
            caption="today"
          />
          <View style={styles.heroStats}>
            <HeroStat
              icon="checkmark-circle-outline"
              label="Tasks"
              value={`${tasksCompleted}/${tasksCompleted + tasksDue}`}
              tone={theme.colors.info}
              onPress={onPressTasks}
            />
            <HeroStat
              icon="repeat-outline"
              label="Habits"
              value={`${habitsCompleted}/${habitsTarget}`}
              tone={theme.colors.accent}
              onPress={onPressHabits}
            />
            <HeroStat
              icon="time-outline"
              label="Routines"
              value={`${routinesCompleted}/${routinesActive}`}
              tone={theme.colors.warning}
              onPress={onPressRoutines}
            />
          </View>
        </View>
      </Card>
    </FadeInView>
  );
});

const HeroStat = memo(function HeroStat({
  icon,
  label,
  value,
  tone,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  tone: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.heroStat, pressed && onPress ? { opacity: 0.55 } : null]}
    >
      <View style={[styles.heroStatDot, { backgroundColor: tone }]} />
      <View style={{ flex: 1 }}>
        <Text variant="caption" color="textMuted">
          {label}
        </Text>
        <Text variant="bodyStrong">{value}</Text>
      </View>
      <Ionicons name={icon} size={16} color={tone} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  hero: { marginBottom: spacing.lg },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
  heroStats: { flex: 1, gap: spacing.md },
  heroStat: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroStatDot: { width: 8, height: 8, borderRadius: 4 },
});
