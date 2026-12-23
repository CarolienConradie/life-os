import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { Checkbox } from '@/components/Checkbox';
import { Pressable } from '@/components/Pressable';
import { ProgressRing } from '@/components/ProgressRing';
import { motion } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/hooks/useTheme';
import type { Habit } from '@/types';
import {
  dayAmount,
  isMeasured,
  isPeriodComplete,
  periodCompletions,
  progressLabel,
  skipOn,
  todayISO,
  USE_NATIVE_DRIVER,
} from '@/utils';

import { HabitAmountSheet } from './HabitAmountSheet';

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
  /** Render as complete while the store mutation settles, so the check has time
   *  to animate before the row is filtered out of its list. */
  pendingComplete?: boolean;
}

/**
 * The habit completion control, shared by the card, dashboard summary and
 * detail screen so the interaction is identical everywhere.
 *
 *   single-target (1×): a check circle, tap toggles done/undone.
 *   multi-target (n×):   a progress ring showing `done/target`, tap increments,
 *                        long-press decrements.
 *   measured (2,000 ml): a ring filling with the day's amount, tap opens the
 *                        amount sheet, long-press takes off the last amount.
 *                        The sheet lives here, so every surface that shows a
 *                        habit can log an amount without wiring it up.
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
  pendingComplete = false,
}: HabitStepperProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const viewDate = date ?? todayISO();
  const accent = habit.color || theme.colors.accent;

  const target = Math.max(1, habit.targetPerPeriod);
  const done = periodCompletions(habit, viewDate);
  const complete = pendingComplete || isPeriodComplete(habit, viewDate);
  const skip = skipOn(habit, viewDate);
  const multi = target > 1;
  const measured = isMeasured(habit);
  const amount = measured ? dayAmount(habit, viewDate) : 0;
  const [measuring, setMeasuring] = useState(false);

  // A gentle pop whenever the logged count changes: the control shrinks and
  // springs back. The cleanup restores the resting scale on any interruption so
  // the control can never be left mid-pop.
  const scale = useRef(new Animated.Value(1)).current;
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    if (reduced) {
      scale.setValue(1);
      return;
    }
    scale.setValue(0.86);
    // Native gets the spring; web gets an equivalent eased timing. A JS-driven
    // spring does not reliably tick on react-native-web and could leave the
    // control stranded at 0.86: a timing always lands on its `toValue`, so the
    // pop is available everywhere instead of only on device.
    const anim = USE_NATIVE_DRIVER
      ? Animated.spring(scale, {
          toValue: 1,
          friction: 4,
          tension: 100,
          useNativeDriver: true,
        })
      : Animated.timing(scale, {
          toValue: 1,
          duration: motion.duration.base,
          easing: Easing.out(Easing.back(2)),
          useNativeDriver: false,
        });
    anim.start(({ finished }) => {
      if (!finished) scale.setValue(1);
    });
    return () => {
      anim.stop();
      scale.setValue(1);
    };
  }, [done, amount, reduced, scale]);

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
    // A skipped/missed day is "handled": tapping it undoes the skip (back to
    // pending) rather than logging a completion on top of it.
    if (dashed) {
      onClearSkip?.();
      return;
    }
    if (!multi && complete) onDecrement();
    else onIncrement();
  };

  const icon = skip === 'excused' ? 'pause' : 'close';
  const iconColor =
    skip === 'excused'
      ? theme.colors.accentDeep
      : skip === 'miss'
        ? theme.colors.danger
        : theme.colors.onPrimary;

  // A skipped/missed day keeps its own dashed marker (Checkbox has no skip
  // state), and multi-target habits keep the progress ring. Everything else,
  // the common single-target "one tap = done" case, reuses the shared Checkbox
  // so habits and tasks complete with the exact same control and animation.
  if (dashed) {
    return (
      <Pressable
        onPress={handlePress}
        onLongPress={multi ? onDecrement : undefined}
        delayLongPress={300}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={6}
      >
        <View
          style={[
            styles.circle,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: 'transparent',
              borderColor,
              borderStyle: 'dashed',
            },
          ]}
        >
          <Ionicons name={icon} size={Math.round(size * 0.46)} color={iconColor} />
        </View>
      </Pressable>
    );
  }

  if (measured) {
    return (
      <>
        <Pressable
          onPress={() => setMeasuring(true)}
          onLongPress={onDecrement}
          delayLongPress={300}
          accessibilityRole="button"
          accessibilityLabel={`${habit.name}: ${progressLabel(amount, habit.measure)}. Log an amount`}
          accessibilityActions={[
            { name: 'activate', label: 'Log an amount' },
            { name: 'decrement', label: 'Take off the last amount' },
          ]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'decrement') onDecrement();
            else setMeasuring(true);
          }}
          hitSlop={6}
        >
          <Animated.View style={{ transform: [{ scale }] }}>
            <ProgressRing
              progress={Math.min(1, amount / habit.measure.target)}
              size={size}
              strokeWidth={4}
              duration={motion.duration.slow}
              color={accent}
              label={complete ? '✓' : '＋'}
              labelSize={Math.round(size * 0.4)}
            />
          </Animated.View>
        </Pressable>
        <HabitAmountSheet
          habit={measuring ? habit : null}
          date={viewDate}
          onClose={() => setMeasuring(false)}
        />
      </>
    );
  }

  // Multi-target: a progress ring showing how far toward the target. The centre
  // is a "+" (tap to add one) rather than a bare number, so it reads as an
  // action; a check replaces it once the target is met. Long-press removes one.
  // The exact count lives in the row/pill meta so it isn't lost.
  if (multi) {
    return (
      <Pressable
        onPress={handlePress}
        onLongPress={onDecrement}
        delayLongPress={300}
        accessibilityRole="button"
        accessibilityLabel={label}
        // Long-press is the touch gesture for taking one off; a screen reader
        // gets the same as a named action instead of a gesture it can't make.
        accessibilityActions={[
          { name: 'activate', label: 'Add one' },
          { name: 'decrement', label: 'Take one off' },
        ]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'decrement') onDecrement();
          else handlePress();
        }}
        hitSlop={6}
      >
        <Animated.View style={{ transform: [{ scale }] }}>
          <ProgressRing
            progress={done / target}
            size={size}
            strokeWidth={4}
            // A stepper ring answers a tap; it should not sweep at the ambient
            // tempo the dashboard's glance rings use.
            duration={motion.duration.slow}
            color={accent}
            label={complete ? '✓' : '＋'}
            labelSize={Math.round(size * 0.4)}
          />
        </Animated.View>
      </Pressable>
    );
  }

  // Single-target habit: the same control tasks use. Haptics are owned by the
  // parent's completion feedback, so the checkbox's own are suppressed.
  return (
    <Checkbox
      checked={complete}
      onToggle={handlePress}
      color={accent}
      size={size}
      haptics={false}
      accessibilityLabel={`Log ${habit.name}`}
    />
  );
}

const styles = StyleSheet.create({
  circle: {
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
