import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';

import { ProgressRing } from '@/components/ProgressRing';
import { Text } from '@/components/Text';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/hooks/useTheme';
import type { Habit } from '@/types';
import { isPeriodComplete, periodCompletions, skipOn, todayISO, USE_NATIVE_DRIVER } from '@/utils';

interface HabitStepperProps {
  habit: Habit;
  /** Date the control acts on. Defaults to today. */
  date?: string;
  /** Add one completion (capped at target by the store). */
  onIncrement: () => void;
  /** Remove one completion. Bound to long-press for multi-target habits. */
  onDecrement: () => void;
  /** Clear a logged skip for the day. Tapping a skipped control undoes it. */
  onClearSkip?: () => void;
  /** Diameter of the control. Min 44 for a comfortable touch target. */
  size?: number;
}

/**
 * The habit completion control, shared by the card, dashboard summary and
 * detail screen so the interaction is identical everywhere.
 *
 *   single-target (1×): a check circle — tap toggles done/undone.
 *   multi-target (n×):   a progress ring showing `done/target` — tap increments,
 *                        long-press decrements.
 *
 * Excused skips and owned misses render as a dashed ring so the day reads as
 * "handled" rather than "missed". A tap still increments, which clears the skip
 * via the store's completion logic.
 */
export function HabitStepper({
  habit,
  date,
  onIncrement,
  onDecrement,
  onClearSkip,
  size = 44,
}: HabitStepperProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const viewDate = date ?? todayISO();
  const accent = habit.color || theme.colors.accent;

  const target = Math.max(1, habit.targetPerPeriod);
  const done = periodCompletions(habit, viewDate);
  const complete = isPeriodComplete(habit, viewDate);
  const skip = skipOn(habit, viewDate);
  const multi = target > 1;

  // A gentle pop whenever the logged count changes.
  //
  // Deliberately native-only. The pop shrinks the control and springs it back,
  // so it is only safe where the animation is guaranteed to finish: on
  // react-native-web the JS-driven spring does not reliably tick, which leaves
  // the stepper permanently at 0.86 — a visibly shrunken control, which is far
  // worse than no animation. The cleanup restores the resting scale on any
  // interruption so the control can never be left mid-pop.
  const scale = useRef(new Animated.Value(1)).current;
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    if (reduced || !USE_NATIVE_DRIVER) {
      scale.setValue(1);
      return;
    }
    scale.setValue(0.86);
    const anim = Animated.spring(scale, {
      toValue: 1,
      friction: 5,
      tension: 140,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    anim.start(({ finished }) => {
      if (!finished) scale.setValue(1);
    });
    return () => {
      anim.stop();
      scale.setValue(1);
    };
  }, [done, reduced, scale]);

  const dashed = skip != null;
  const borderColor =
    skip === 'excused'
      ? theme.colors.accent
      : skip === 'miss'
        ? theme.colors.danger
        : complete
          ? accent
          : theme.colors.border;

  const label = dashed
    ? `${habit.name}: ${skip === 'excused' ? 'skipped' : 'missed'} today. Tap to undo.`
    : `${habit.name}: ${done} of ${target} logged. ${
        multi ? 'Tap to add one, long-press to remove one.' : 'Tap to toggle.'
      }`;

  const handlePress = () => {
    // A skipped/missed day is "handled" — tapping it undoes the skip (back to
    // pending) rather than logging a completion on top of it.
    if (dashed) {
      onClearSkip?.();
      return;
    }
    if (!multi && complete) onDecrement();
    else onIncrement();
  };

  const icon =
    skip === 'excused'
      ? 'pause'
      : skip === 'miss'
        ? 'close'
        : complete
          ? 'checkmark'
          : !multi
            ? 'add'
            : null;
  const iconColor =
    skip === 'excused'
      ? theme.colors.accentDeep
      : skip === 'miss'
        ? theme.colors.danger
        : complete
          ? theme.colors.onPrimary
          : theme.colors.textMuted;

  // Multi-target: a progress ring showing how far toward the target. The centre
  // is a "+" (tap to add one) rather than a bare number, so it reads as an
  // action; a check replaces it once the target is met. Long-press removes one.
  // The exact count lives in the row/pill meta so it isn't lost.
  if (multi && !dashed) {
    return (
      <Pressable
        onPress={handlePress}
        onLongPress={onDecrement}
        delayLongPress={300}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={6}
      >
        <Animated.View style={{ transform: [{ scale }] }}>
          <ProgressRing
            progress={done / target}
            size={size}
            strokeWidth={4}
            color={accent}
            label={complete ? '✓' : '＋'}
            labelSize={Math.round(size * 0.4)}
          />
        </Animated.View>
      </Pressable>
    );
  }

  // Single-target (or a skipped multi): a check circle.
  return (
    <Pressable
      onPress={handlePress}
      onLongPress={multi ? onDecrement : undefined}
      delayLongPress={300}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
    >
      <Animated.View
        style={[
          styles.circle,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: complete && !dashed ? accent : 'transparent',
            borderColor,
            borderStyle: dashed ? 'dashed' : 'solid',
            transform: [{ scale }],
          },
        ]}
      >
        {icon ? (
          <Ionicons name={icon} size={Math.round(size * 0.46)} color={iconColor} />
        ) : (
          <Text variant="bodyStrong" style={{ color: accent }}>
            {done}
          </Text>
        )}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  circle: {
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
