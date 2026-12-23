import Ionicons from '@expo/vector-icons/Ionicons';
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { HabitIcon } from '@/components/HabitIcon';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { HABIT_CATEGORY_BY_ID } from '@/constants/habits';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Habit, ISODateString } from '@/types';
import {
  addDays,
  challengeLabel,
  daysWord,
  formatDate,
  habitStart,
  isOverOn,
  quitRun,
  slipsOn,
  slipsWord,
  todayISO,
} from '@/utils';

interface QuitHabitCardProps {
  habit: Habit;
  /** The day the buttons act on. Defaults to today. */
  date?: ISODateString;
  onLogSlip: () => void;
  onRemoveSlip: () => void;
  onPress?: () => void;
}

/** "12 days since a recorded slip", or since the start when there was none. */
export function quitRunLabel(habit: Habit, today: ISODateString = todayISO()): string {
  const run = quitRun(habit, today);
  const over = (habit.allowance ?? 0) > 0 ? 'going over' : 'a recorded slip';
  if (run.since && run.days === 0) return 'Starting again today';
  if (run.since) return `${daysWord(run.days)} since ${over}`;
  if (run.days === 0) return 'Started today';
  return `None recorded since ${formatDate(habitStart(habit))}`;
}

/**
 * A habit being broken, on the Habits tab. The opposite shape to `HabitCard`:
 * the number that matters is days *since*, the button records a slip rather
 * than a success, and an empty day is the good one: drawn plain, because
 * "none recorded" is all the app knows about it.
 */
function QuitHabitCardImpl({ habit, date, onLogSlip, onRemoveSlip, onPress }: QuitHabitCardProps) {
  const theme = useTheme();
  const today = todayISO();
  const viewDate = date ?? today;
  const isViewingToday = viewDate === today;
  const accent = habit.color || HABIT_CATEGORY_BY_ID[habit.category]?.color || theme.colors.accent;
  const allowance = habit.allowance ?? 0;
  const slips = slipsOn(habit, viewDate);
  const challenge = challengeLabel(habit, today);
  const born = habitStart(habit);
  const days = Array.from({ length: 7 }, (_, i) => addDays(viewDate, i - 6));
  const dayWord = isViewingToday ? 'today' : 'that day';
  const slipLine =
    slips === 0
      ? `None recorded ${dayWord}`
      : `${slipsWord(slips)} ${dayWord}${allowance > 0 ? ` · ${allowance} allowed` : ''}`;

  return (
    <Card onPress={onPress} padding={16} holdsControls accessibilityLabel={`Open ${habit.name}`}>
      <View style={styles.top}>
        <View style={[styles.icon, { backgroundColor: accent + '22' }]}>
          <HabitIcon icon={habit.icon} size={20} color={accent} />
        </View>
        <View style={styles.titles}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {habit.name}
          </Text>
          <Text variant="caption" color="textSecondary">
            {quitRunLabel(habit, today)}
          </Text>
          <Text variant="caption" color="textMuted">
            {slipLine}
          </Text>
          {challenge && (
            <Text variant="caption" color="textMuted">
              {challenge}
            </Text>
          )}
        </View>
        {slips > 0 && (
          <Pressable
            onPress={onRemoveSlip}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Take a slip off ${habit.name} ${dayWord}`}
            style={styles.undo}
          >
            <Ionicons name="remove" size={18} color={theme.colors.textMuted} />
          </Pressable>
        )}
        <Pressable
          onPress={onLogSlip}
          accessibilityRole="button"
          accessibilityLabel={`Record a slip for ${habit.name} ${dayWord}`}
          style={[styles.slipButton, { borderColor: theme.colors.border }]}
        >
          <Ionicons name="add" size={16} color={theme.colors.text} />
          <Text variant="caption" style={{ color: theme.colors.text, fontWeight: '600' }}>
            Slip
          </Text>
        </Pressable>
      </View>

      <View style={styles.strip}>
        {days.map((d) => {
          const n = slipsOn(habit, d);
          const before = d < born;
          const over = isOverOn(habit, d);
          return (
            <View
              key={d}
              style={[
                styles.dot,
                before
                  ? { backgroundColor: 'transparent' }
                  : over
                    ? { backgroundColor: theme.colors.warning }
                    : n > 0
                      ? { borderWidth: 1.5, borderColor: theme.colors.warning }
                      : { backgroundColor: theme.colors.backgroundDim },
                // The day shown, marked only while it has nothing else to say.
                d === viewDate && n === 0 && { borderWidth: 1.5, borderColor: accent },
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
  undo: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slipButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2xs'],
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  strip: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  dot: { flex: 1, height: 8, borderRadius: radius.full },
});

export const QuitHabitCard = memo(QuitHabitCardImpl);
