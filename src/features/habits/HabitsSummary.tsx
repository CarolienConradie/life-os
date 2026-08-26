import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { ProgressRing } from '@/components/ProgressRing';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useGraceStreak } from '@/hooks/useGraceStreak';
import { useTheme } from '@/hooks/useTheme';
import { selectActiveHabits, useHabitsStore } from '@/store/habitsStore';
import { isHabitDueOn, isPeriodComplete, periodCompletions, skipOn, todayISO } from '@/utils';

import { HabitStepper } from './HabitStepper';

/**
 * Dashboard habit module: a progress ring for today, a streak summary, and
 * tappable pills to complete daily habits without leaving the dashboard.
 */
export function HabitsSummary({
  onPressHabit,
  onSkipHabit,
}: {
  onPressHabit?: (id: string) => void;
  /** Long-press callback — typically opens a skip sheet. */
  onSkipHabit?: (id: string) => void;
}) {
  const theme = useTheme();
  const allHabits = useHabitsStore(selectActiveHabits);
  const habits = allHabits.filter((h) => isHabitDueOn(h, todayISO()));
  const increment = useHabitsStore((s) => s.increment);
  const decrement = useHabitsStore((s) => s.decrement);
  const clearSkip = useHabitsStore((s) => s.clearSkip);
  const streakOf = useGraceStreak();

  if (habits.length === 0) {
    return (
      <Card tone="muted" padding={16}>
        <Text variant="body" color="textMuted">
          No habits yet. Build a rhythm from the Habits tab.
        </Text>
      </Card>
    );
  }

  const today = todayISO();
  // Skipped habits are "handled" — excluded from today's progress math (matching
  // Up Next), but still shown as skipped chips below so they can be undone.
  const active = habits.filter((h) => !skipOn(h, today));
  const done = active.filter((h) => isPeriodComplete(h, today)).length;
  const ratio = active.length ? done / active.length : 1;
  const bestStreak = habits.reduce((max, h) => Math.max(max, streakOf(h)), 0);

  const headline =
    active.length === 0
      ? 'All handled today'
      : ratio >= 1
        ? 'All done today'
        : `${done} of ${active.length} today`;
  const subline = bestStreak > 0 ? `Longest active streak · ${bestStreak}` : 'Tap a habit to begin';

  return (
    <Card padding={18}>
      <View style={styles.top}>
        <ProgressRing
          progress={ratio}
          size={72}
          strokeWidth={7}
          label={active.length ? `${done}/${active.length}` : '✓'}
        />
        <View style={styles.summary}>
          <Text variant="subheading">{headline}</Text>
          <View style={styles.streakRow}>
            <Ionicons name="flame-outline" size={14} color={theme.colors.textMuted} />
            <Text variant="caption" color="textMuted">
              {subline}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pills}
      >
        {habits.map((habit) => {
          const target = Math.max(1, habit.targetPerPeriod);
          const done = periodCompletions(habit, today);
          const unitLabel = habit.unit ? ` ${habit.unit}` : '';
          const caption =
            target > 1 ? `${done}/${target}${unitLabel}` : habit.name.length > 10 ? '' : '';
          // Same completion control as the Habits page (ring + "＋" for
          // multi-count, check for single, dashed for skipped) so a habit reads
          // and behaves identically everywhere.
          return (
            <Pressable
              key={habit.id}
              style={styles.chip}
              onPress={() => onPressHabit?.(habit.id)}
              onLongPress={() => onSkipHabit?.(habit.id)}
              delayLongPress={300}
              accessibilityRole="button"
              accessibilityLabel={`Open ${habit.name}`}
            >
              <HabitStepper
                habit={habit}
                date={today}
                size={44}
                // Feedback fires from the habits store, so every surface gets
                // it — no per-screen call to forget.
                onIncrement={() => void increment(habit.id)}
                onDecrement={() => void decrement(habit.id)}
                onClearSkip={() => void clearSkip(habit.id, today)}
              />
              <Text
                variant="caption"
                numberOfLines={1}
                color="textSecondary"
                style={styles.chipName}
              >
                {habit.name}
              </Text>
              {caption ? (
                <Text variant="caption" color="textFaint">
                  {caption}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  summary: { flex: 1, gap: spacing.xs },
  streakRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pills: {
    gap: spacing['md+'],
    marginTop: spacing.lg,
    paddingBottom: spacing['2xs'],
    paddingHorizontal: spacing['2xs'],
  },
  chip: { width: 64, alignItems: 'center', gap: spacing['xs+'] },
  chipName: { textAlign: 'center', maxWidth: 64 },
});
