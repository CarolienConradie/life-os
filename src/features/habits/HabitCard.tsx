import { Ionicons } from '@expo/vector-icons';
import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { HABIT_CATEGORY_BY_ID } from '@/constants/habits';
import { radius, spacing } from '@/constants/theme';
import { useGraceStreak } from '@/hooks/useGraceStreak';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore } from '@/store/settingsStore';
import type { Habit } from '@/types';
import {
  addDays,
  completeDaysInWeek,
  completionsOn,
  formatTimeLabel,
  loggedOn,
  periodCompletions,
  todayISO,
  unresolvedCategoryLabel,
} from '@/utils';

import { HabitStepper } from './HabitStepper';

interface HabitCardProps {
  habit: Habit;
  /** ISO date to display/act on. Defaults to today. */
  date?: string;
  /** Add one completion for the shown date (capped at target by the store). */
  onIncrement?: () => void;
  /** Remove one completion for the shown date (stepper long-press). */
  onDecrement?: () => void;
  /** Clear a logged skip for the shown date (tap on a skipped control). */
  onClearSkip?: () => void;
  onPress?: () => void;
  /** Optional: opens the skip picker (long-press / "..." menu). */
  onLongPress?: () => void;
}

/** Last 7 days ending at `anchor`, oldest → newest, for the inline rhythm strip. */
function lastSevenDays(anchor: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(anchor, i - 6));
}

/** The streak, read next to a flame: `12d`, `4w`, or an invitation at zero.
 *  Short on purpose — the flame already says "streak", so spelling it out again
 *  spent half a metadata row on a word the icon had covered. */
function streakLabel(habit: Habit, streak: number): string {
  if (streak === 0) return habit.cadence === 'weekly' ? 'Start this week' : 'Start today';
  return `${streak}${habit.cadence === 'weekly' ? 'w' : 'd'}`;
}

function HabitCardImpl({
  habit,
  date,
  onIncrement,
  onDecrement,
  onClearSkip,
  onPress,
  onLongPress,
}: HabitCardProps) {
  const theme = useTheme();
  const viewDate = date ?? todayISO();
  const customCats = useSettingsStore((s) => s.customHabitCategories);
  const category = HABIT_CATEGORY_BY_ID[habit.category] ??
    customCats.find((c) => c.id === habit.category) ?? {
      label: unresolvedCategoryLabel(habit.category),
      color: theme.colors.textMuted,
      icon: 'ellipse-outline',
      id: habit.category,
    };
  const accent = habit.color || category.color;
  const streak = useGraceStreak()(habit);
  const target = Math.max(1, habit.targetPerPeriod);
  const done = periodCompletions(habit, viewDate);
  const weekDays = completeDaysInWeek(habit);
  const days = lastSevenDays(viewDate);
  // Multi-count habits show their running count + unit, since the ring control
  // now shows a "+" rather than the number.
  const multi = target > 1;
  const unitLabel = habit.unit ? ` ${habit.unit}` : '';

  return (
    <Card onPress={onPress} onLongPress={onLongPress} padding={16}>
      <View style={styles.top}>
        <View style={[styles.icon, { backgroundColor: accent + '22' }]}>
          <Ionicons
            name={(habit.icon as keyof typeof Ionicons.glyphMap) ?? 'sparkles-outline'}
            size={20}
            color={accent}
          />
        </View>
        <View style={styles.titles}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {habit.name}
          </Text>
          <View style={styles.metaRow}>
            {/* The habit's slot in the day — this is what the list is ordered
                by, so it needs to be visible on the row. */}
            {habit.reminderTime && (
              <>
                <Ionicons name="time-outline" size={12} color={theme.colors.textMuted} />
                <Text variant="caption" color="textMuted">
                  {formatTimeLabel(habit.reminderTime)} ·
                </Text>
              </>
            )}
            {(habit.linkedGoalIds?.length ?? 0) > 0 && (
              <>
                <Ionicons name="flag-outline" size={12} color={theme.colors.textFaint} />
                <Text variant="caption" color="textFaint">
                  {habit.linkedGoalIds!.length} goal{habit.linkedGoalIds!.length === 1 ? '' : 's'} ·
                </Text>
              </>
            )}
            {habit.cadence === 'weekly' ? (
              <>
                <Ionicons name="flame-outline" size={13} color={theme.colors.textMuted} />
                <Text variant="caption" color="textMuted">
                  {streakLabel(habit, streak)}
                </Text>
                {multi && (
                  <Text variant="caption" color="textFaint">
                    · {done}/{target}
                    {unitLabel}
                  </Text>
                )}
              </>
            ) : (
              <>
                {streak > 0 && (
                  <>
                    <Ionicons name="flame-outline" size={13} color={theme.colors.textMuted} />
                    <Text variant="caption" color="textMuted">
                      {streak}d ·
                    </Text>
                  </>
                )}
                {multi ? (
                  <Text variant="caption" color="textMuted">
                    {done}/{target}
                    {unitLabel} today
                  </Text>
                ) : (
                  <Text variant="caption" color="textMuted">
                    {weekDays > 0 ? `${weekDays}/7 this week` : 'A fresh week'}
                  </Text>
                )}
              </>
            )}
          </View>
        </View>

        {onLongPress && (
          <Pressable
            onPress={onLongPress}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`More options for ${habit.name}`}
            style={styles.moreBtn}
          >
            <Ionicons name="ellipsis-horizontal" size={18} color={theme.colors.textFaint} />
          </Pressable>
        )}

        <HabitStepper
          habit={habit}
          date={viewDate}
          onIncrement={onIncrement ?? (() => {})}
          onDecrement={onDecrement ?? (() => {})}
          onClearSkip={onClearSkip}
        />
      </View>

      <View style={styles.strip}>
        {days.map((d) => {
          const isToday = d === viewDate;
          const count = completionsOn(habit, d);
          const filled = loggedOn(habit, d);
          // Opacity scales gently with how much of the daily target was met.
          const intensity =
            habit.cadence === 'daily' ? Math.min(1, count / target) : filled ? 1 : 0;
          return (
            <View
              key={d}
              style={[
                styles.dot,
                {
                  backgroundColor: filled ? accent : theme.colors.backgroundDim,
                  opacity: filled ? 0.45 + 0.55 * intensity : 1,
                  borderColor: isToday ? accent : 'transparent',
                  borderWidth: isToday ? 1.5 : 0,
                },
              ]}
            />
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titles: { flex: 1, gap: spacing['2xs'] },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  moreBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -4,
  },
  strip: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  dot: { flex: 1, height: 8, borderRadius: radius.full },
});

export const HabitCard = memo(HabitCardImpl);
