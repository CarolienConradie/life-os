import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { ProgressRing } from '@/components/ProgressRing';
import { Text } from '@/components/Text';
import { HABIT_CATEGORY_BY_ID } from '@/constants/habits';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';
import { useGraceStreak } from '@/hooks/useGraceStreak';
import { useTheme } from '@/hooks/useTheme';
import { selectActiveHabits, useHabitsStore } from '@/store/habitsStore';
import { isHabitDueOn, isPeriodComplete, periodCompletions, skipOn, todayISO } from '@/utils';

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
  const clearSkip = useHabitsStore((s) => s.clearSkip);
  const { fire: fireFeedback } = useCompletionFeedback();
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
          const accent =
            habit.color || HABIT_CATEGORY_BY_ID[habit.category]?.color || theme.colors.accent;
          const skip = skipOn(habit, today);
          const complete = isPeriodComplete(habit, today);
          const target = Math.max(1, habit.targetPerPeriod);
          const done = periodCompletions(habit, today);
          const streak = streakOf(habit);
          const multi = target > 1;
          const unitLabel = habit.unit ? ` ${habit.unit}` : '';

          // Skipped chip: dashed + paused, and a tap undoes the skip — the same
          // interaction as the card/detail steppers, so skip state reads and
          // behaves identically on every surface.
          if (skip) {
            return (
              <Pressable
                key={habit.id}
                onPress={() => {
                  void clearSkip(habit.id, today);
                }}
                onLongPress={() => onPressHabit?.(habit.id)}
                delayLongPress={300}
                accessibilityRole="button"
                accessibilityLabel={`${habit.name}, ${
                  skip === 'excused' ? 'skipped' : 'missed'
                } today. Tap to undo.`}
                style={[
                  styles.pill,
                  {
                    backgroundColor: theme.colors.backgroundDim,
                    borderColor: skip === 'miss' ? theme.colors.danger : theme.colors.border,
                    borderStyle: 'dashed',
                  },
                ]}
              >
                <Ionicons
                  name={skip === 'miss' ? 'close' : 'pause'}
                  size={14}
                  color={skip === 'miss' ? theme.colors.danger : theme.colors.textMuted}
                />
                <Text variant="caption" numberOfLines={1} color="textMuted" style={styles.pillName}>
                  {habit.name}
                </Text>
              </Pressable>
            );
          }

          return (
            <Pressable
              key={habit.id}
              onPress={() => {
                // Tap logs one (capped at target). A quick-add surface, so no
                // decrement here — that lives on the card and detail steppers.
                void increment(habit.id);
                fireFeedback('habitLogged');
              }}
              onLongPress={() => (onSkipHabit ? onSkipHabit(habit.id) : onPressHabit?.(habit.id))}
              delayLongPress={300}
              accessibilityRole="button"
              accessibilityLabel={
                target > 1
                  ? `${habit.name}, ${done} of ${target} today. Tap to add one.`
                  : `${habit.name}${complete ? ', done' : ''}. Tap to complete.`
              }
              style={[
                styles.pill,
                {
                  backgroundColor: complete ? accent : theme.colors.backgroundDim,
                  borderColor: complete ? accent : theme.colors.border,
                },
              ]}
            >
              <Ionicons
                name={
                  complete
                    ? 'checkmark'
                    : multi
                      ? 'add'
                      : ((habit.icon as keyof typeof Ionicons.glyphMap) ?? 'ellipse-outline')
                }
                size={14}
                color={complete ? theme.colors.onPrimary : accent}
              />
              <Text
                variant="caption"
                numberOfLines={1}
                style={{
                  color: complete ? theme.colors.onPrimary : theme.colors.textSecondary,
                  fontWeight: '600',
                }}
              >
                {habit.name}
              </Text>
              {multi && !complete ? (
                <Text variant="caption" color="textFaint">
                  {done}/{target}
                  {unitLabel}
                </Text>
              ) : (
                streak > 0 &&
                !complete && (
                  <Text variant="caption" color="textFaint">
                    {streak}
                  </Text>
                )
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  summary: { flex: 1, gap: 4 },
  streakRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  pills: { gap: 8, marginTop: 16, paddingBottom: 2 },
  pillName: { flexShrink: 1 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
