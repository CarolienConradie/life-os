import Ionicons from '@expo/vector-icons/Ionicons';
import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { HabitIcon } from '@/components/HabitIcon';
import { Text } from '@/components/Text';
import { HABIT_CATEGORY_BY_ID } from '@/constants/habits';
import { radius, spacing } from '@/constants/theme';
import { useGraceStreak } from '@/hooks/useGraceStreak';
import { useTheme } from '@/hooks/useTheme';
import { useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import type { Habit } from '@/types';
import {
  addDays,
  canTime,
  challengeLabel,
  completionsOn,
  dayAmount,
  formatTimeLabel,
  isMeasured,
  isScheduledOn,
  isSpanCadence,
  isTiming,
  loggedOn,
  paceLabel,
  periodCompletions,
  progressLabel,
  stackedOn,
  todayISO,
  unresolvedCategoryLabel,
  weekProgress,
} from '@/utils';

import { HabitStepper } from './HabitStepper';
import { HabitTimer } from './HabitTimer';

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

/** The streak, read next to a flame: `12d`, `4w`, `3mo`, or an invitation at
 *  zero. Short on purpose — the flame already says "streak", so spelling it
 *  out again spent half a metadata row on a word the icon had covered. A
 *  stretch habit's run is in stretches, which have no letter: "3 in a row". */
function streakLabel(habit: Habit, streak: number): string {
  if (streak === 0) {
    if (habit.cadence === 'weekly') return 'Start this week';
    if (habit.cadence === 'perMonth') return 'Start this month';
    return habit.cadence === 'perDays' ? 'Start this stretch' : 'Start today';
  }
  if (habit.cadence === 'weekly') return `${streak}w`;
  if (habit.cadence === 'perMonth') return `${streak}mo`;
  return habit.cadence === 'perDays' ? `${streak} in a row` : `${streak}d`;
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
  const challenge = challengeLabel(habit, todayISO());
  const ended = !!habit.endDate && todayISO() > habit.endDate;
  // This week out of the days it is scheduled — a Mon/Wed/Fri habit kept on
  // all three is "3 of 3", not "3/7".
  const week = weekProgress(habit, viewDate);
  const isViewingToday = viewDate === todayISO();
  const days = lastSevenDays(viewDate);
  // Multi-count habits show their running count + unit, since the ring control
  // now shows a "+" rather than the number.
  const multi = target > 1;
  const unitLabel = habit.unit ? ` ${habit.unit}` : '';
  const stackedFrom = stackedOn(habit, viewDate);
  const stackedRoutine = useRoutinesStore((s) =>
    stackedFrom ? s.routines.find((r) => r.id === stackedFrom.routineId)?.name : undefined,
  );

  return (
    <Card onPress={onPress} onLongPress={onLongPress} padding={16}>
      <View style={styles.top}>
        <View style={[styles.icon, { backgroundColor: accent + '22' }]}>
          <HabitIcon icon={habit.icon} size={20} color={accent} />
        </View>
        <View style={styles.titles}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {habit.name}
          </Text>
          {/* Whole pieces that wrap as pieces: at phone width the line used to
              break inside "9:00 PM" and "1 of 7 this week". */}
          <View style={styles.metaRow}>
            {/* The habit's slot in the day — this is what the list is ordered
                by, so it needs to be visible on the row. */}
            {habit.reminderTime && (
              <View style={styles.metaItem}>
                <Ionicons name="time-outline" size={12} color={theme.colors.textMuted} />
                <Text variant="caption" color="textMuted" numberOfLines={1}>
                  {formatTimeLabel(habit.reminderTime)}
                </Text>
              </View>
            )}
            {isSpanCadence(habit.cadence) ? (
              <>
                <View style={styles.metaItem}>
                  <Ionicons name="flame-outline" size={13} color={theme.colors.textMuted} />
                  <Text variant="caption" color="textMuted" numberOfLines={1}>
                    {streakLabel(habit, streak)}
                  </Text>
                </View>
                {/* Where the span stands, and how long it has left: the whole
                    of "on pace", said as arithmetic — two pieces, so the row
                    wraps between them rather than cutting the days off. */}
                {paceLabel(habit, viewDate)
                  .split(' · ')
                  .map((part) => (
                    <Text key={part} variant="caption" color="textFaint" numberOfLines={1}>
                      {part}
                    </Text>
                  ))}
              </>
            ) : (
              <>
                {streak > 0 && (
                  <View style={styles.metaItem}>
                    <Ionicons name="flame-outline" size={13} color={theme.colors.textMuted} />
                    <Text variant="caption" color="textMuted" numberOfLines={1}>
                      {streak}d
                    </Text>
                  </View>
                )}
                {/* Nothing to say about this week once a challenge is over:
                    its result, below, is the whole story. */}
                {!ended && (
                  <Text variant="caption" color="textMuted" numberOfLines={1}>
                    {isMeasured(habit)
                      ? `${progressLabel(dayAmount(habit, viewDate), habit.measure)}${isViewingToday ? ' today' : ''}`
                      : multi
                        ? `${done}/${target}${unitLabel}${isViewingToday ? ' today' : ''}`
                        : week.done > 0
                          ? `${week.done} of ${week.due} this week`
                          : 'A fresh week'}
                  </Text>
                )}
              </>
            )}
            {/* Logged by a routine step: where it was done, so a habit ticked
                inside Morning flow doesn't look like a tap nobody made. */}
            {stackedFrom && (
              <View style={styles.metaItem}>
                <Ionicons name="link-outline" size={12} color={theme.colors.textMuted} />
                <Text variant="caption" color="textMuted" numberOfLines={1}>
                  {`Done in ${stackedRoutine ?? 'a routine'}`}
                </Text>
              </View>
            )}
            {/* A challenge says where it is: "Day 12 of 30". */}
            {challenge && (
              <View style={styles.metaItem}>
                <Ionicons name="flag-outline" size={12} color={theme.colors.textMuted} />
                <Text variant="caption" color="textMuted" numberOfLines={1}>
                  {challenge}
                </Text>
              </View>
            )}
            {/* A minutes habit can be timed — started only on today's view, but
                a running one shows on any day so it is never lost track of. */}
            {canTime(habit) && (isViewingToday || isTiming(habit)) && (
              <HabitTimer habit={habit} variant="chip" />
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
          // A day the habit wasn't asked for draws as an outline: not a miss,
          // and it used to look exactly like one.
          const asked = isSpanCadence(habit.cadence) || isScheduledOn(habit, d);
          // Opacity scales gently with how much of the day's target was met.
          const intensity =
            multi && !isSpanCadence(habit.cadence) ? Math.min(1, count / target) : filled ? 1 : 0;
          return (
            <View
              key={d}
              style={[
                styles.dot,
                {
                  backgroundColor: filled
                    ? accent
                    : asked
                      ? theme.colors.backgroundDim
                      : 'transparent',
                  opacity: filled ? 0.45 + 0.55 * intensity : 1,
                  borderColor: isToday ? accent : asked ? 'transparent' : theme.colors.border,
                  borderWidth: isToday ? 1.5 : asked ? 0 : StyleSheet.hairlineWidth,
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
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: spacing.sm,
    rowGap: spacing['2xs'],
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: spacing['2xs'] },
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
