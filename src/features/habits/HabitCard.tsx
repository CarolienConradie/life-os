import { Ionicons } from '@expo/vector-icons';
import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { HABIT_CATEGORY_BY_ID } from '@/constants/habits';
import { useGraceStreak } from '@/hooks/useGraceStreak';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore } from '@/store/settingsStore';
import type { Habit } from '@/types';
import {
  addDays,
  completeDaysInWeek,
  completionsOn,
  isPeriodComplete,
  loggedOn,
  periodCompletions,
  skipOn,
  todayISO,
} from '@/utils';

interface HabitCardProps {
  habit: Habit;
  /** ISO date to display/toggle. Defaults to today. */
  date?: string;
  onToggleToday?: () => void;
  /** Generic toggle callback (preferred over onToggleToday). */
  onToggle?: () => void;
  onPress?: () => void;
  /** Optional: opens the skip picker (long-press / "..." menu). */
  onLongPress?: () => void;
}

/** Last 7 days ending at `anchor`, oldest → newest, for the inline rhythm strip. */
function lastSevenDays(anchor: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(anchor, i - 6));
}

function streakLabel(habit: Habit, streak: number): string {
  if (streak === 0) return habit.cadence === 'weekly' ? 'Start this week' : 'Start today';
  const unit = habit.cadence === 'weekly' ? 'week' : 'day';
  return `${streak} ${unit}${streak === 1 ? '' : 's'} streak`;
}

function HabitCardImpl({ habit, date, onToggleToday, onToggle, onPress, onLongPress }: HabitCardProps) {
  const theme = useTheme();
  const viewDate = date ?? todayISO();
  const handleToggle = onToggle ?? onToggleToday ?? (() => {});
  const customCats = useSettingsStore((s) => s.customHabitCategories);
  const category = HABIT_CATEGORY_BY_ID[habit.category]
    ?? customCats.find((c) => c.id === habit.category)
    ?? { label: habit.category, color: theme.colors.textMuted, icon: 'ellipse-outline', id: habit.category };
  const accent = habit.color || category.color;
  const complete = isPeriodComplete(habit, viewDate);
  const todaySkip = skipOn(habit, viewDate);
  const streak = useGraceStreak()(habit);
  const target = Math.max(1, habit.targetPerPeriod);
  const done = periodCompletions(habit, viewDate);
  const weekDays = completeDaysInWeek(habit);
  const days = lastSevenDays(viewDate);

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
                {target > 1 && (
                  <Text variant="caption" color="textFaint">
                    · {done}/{target}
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
                <Text variant="caption" color="textMuted">
                  {weekDays > 0 ? `${weekDays}/7 this week` : 'A fresh week'}
                </Text>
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
            <Ionicons
              name="ellipsis-horizontal"
              size={18}
              color={theme.colors.textFaint}
            />
          </Pressable>
        )}

        <Pressable
          onPress={handleToggle}
          hitSlop={8}
          style={[
            styles.toggle,
            {
              backgroundColor: complete && !todaySkip ? accent : 'transparent',
              borderColor:
                todaySkip === 'excused'
                  ? theme.colors.accent
                  : todaySkip === 'miss'
                    ? theme.colors.danger
                    : complete
                      ? accent
                      : theme.colors.border,
              borderStyle: todaySkip ? 'dashed' : 'solid',
            },
          ]}
        >
          {todaySkip === 'excused' ? (
            <Ionicons name="pause" size={16} color={theme.colors.accentDeep} />
          ) : todaySkip === 'miss' ? (
            <Ionicons name="close" size={18} color={theme.colors.danger} />
          ) : complete ? (
            <Ionicons name="checkmark" size={20} color={theme.colors.onPrimary} />
          ) : target > 1 && done > 0 ? (
            <Text variant="bodyStrong" style={{ color: accent }}>
              {done}
            </Text>
          ) : (
            <Ionicons name="add" size={20} color={theme.colors.textMuted} />
          )}
        </Pressable>
      </View>

      <View style={styles.strip}>
        {days.map((d) => {
          const isToday = d === viewDate;
          const count = completionsOn(habit, d);
          const filled = loggedOn(habit, d);
          // Opacity scales gently with how much of the daily target was met.
          const intensity = habit.cadence === 'daily' ? Math.min(1, count / target) : filled ? 1 : 0;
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
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titles: { flex: 1, gap: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  moreBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -4,
  },
  toggle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  strip: { flexDirection: 'row', gap: 7, marginTop: 16 },
  dot: { flex: 1, height: 8, borderRadius: 4 },
});

export const HabitCard = memo(HabitCardImpl);
