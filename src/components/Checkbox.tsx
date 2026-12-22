import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { motion } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/hooks/useTheme';
import { USE_NATIVE_DRIVER } from '@/utils/animation';
import { haptic } from '@/utils/haptics';

/** How long the checkmark takes to pop out and vanish on uncheck. */
const CHECK_EXIT_MS = motion.duration.fast + motion.duration.base;

interface CheckboxProps {
  checked: boolean;
  onToggle: () => void;
  color?: string;
  size?: number;
  /**
   * Accessible name — required, for the same reason `IconButton`'s is. A
   * checkbox with state but no name announces "checkbox, not checked" and
   * leaves the user to guess what it belongs to.
   */
  accessibilityLabel: string;
  /** Suppress the built-in tap haptic. Callers that fire their own completion
   *  feedback (e.g. HabitStepper, whose parents own the haptic) set this to
   *  avoid double-vibration. Defaults to true. */
  haptics?: boolean;
}

/** Rounded check control with a soft fill and a scale-pop on check. The
 *  uncheck mirrors it: the checkmark visibly pops out and the fill fades,
 *  so a completed control never just snaps empty. */
export function Checkbox({
  checked,
  onToggle,
  color,
  size = 26,
  haptics = true,
  accessibilityLabel,
}: CheckboxProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const accent = color ?? theme.colors.accent;

  const scale = useRef(new Animated.Value(1)).current;
  const checkScale = useRef(new Animated.Value(checked ? 1 : 0)).current;
  const bgOpacity = useRef(new Animated.Value(checked ? 1 : 0)).current;
  const wasChecked = useRef(checked);

  useEffect(() => {
    if (checked !== wasChecked.current) {
      wasChecked.current = checked;
      if (!reduced) {
        if (checked) {
          Animated.parallel([
            Animated.sequence([
              Animated.timing(scale, {
                toValue: 1.22,
                duration: motion.duration.fast,
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
              Animated.spring(scale, {
                toValue: 1,
                friction: 5,
                tension: 110,
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
            ]),
            Animated.sequence([
              Animated.timing(checkScale, {
                toValue: 1,
                duration: motion.duration.fast,
                easing: Easing.back(1.7),
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
            ]),
            Animated.timing(bgOpacity, {
              toValue: 1,
              duration: motion.duration.base,
              useNativeDriver: false,
            }),
          ]).start();
        } else {
          // Uncheck: pop the checkmark out fully before it disappears instead
          // of snapping it off, so the removal reads as a deliberate motion.
          // The fill stays opaque until the checkmark is gone — fading it in
          // parallel made a white check vanish against the light surface the
          // moment the accent went transparent, so the animation was invisible.
          Animated.parallel([
            Animated.sequence([
              Animated.timing(scale, {
                toValue: 0.9,
                duration: motion.duration.fast,
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
              Animated.spring(scale, {
                toValue: 1,
                friction: 6,
                tension: 120,
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
            ]),
            Animated.sequence([
              Animated.timing(checkScale, {
                toValue: 1.35,
                duration: motion.duration.fast,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
              Animated.timing(checkScale, {
                toValue: 0,
                duration: motion.duration.base,
                easing: Easing.in(Easing.cubic),
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
            ]),
            Animated.sequence([
              // Wait for the checkmark's pop-out above to finish before the
              // fill starts fading — expressed as the sum of that sequence
              // rather than a hard 360 so retuning either token keeps the two
              // halves in step.
              Animated.delay(CHECK_EXIT_MS),
              Animated.timing(bgOpacity, {
                toValue: 0,
                duration: motion.duration.base,
                useNativeDriver: false,
              }),
            ]),
          ]).start();
        }
      } else {
        scale.setValue(1);
        checkScale.setValue(checked ? 1 : 0);
        bgOpacity.setValue(checked ? 1 : 0);
      }
    }
  }, [checked, reduced, scale, checkScale, bgOpacity]);

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel}
      // Both spellings on purpose. `accessibilityState` is what native reads;
      // react-native-web does not translate it to `aria-checked`, so on the web
      // build these announced as an unlabelled state-less checkbox. RN maps the
      // `aria-*` form on native too, so passing both is safe and covers both.
      accessibilityState={{ checked }}
      aria-checked={checked}
      hitSlop={10}
      onPress={() => {
        if (haptics) {
          if (!checked) haptic.success();
          else haptic.light();
        }
        onToggle();
      }}
    >
      <Animated.View
        style={[
          styles.base,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: checked ? accent : theme.colors.controlBorder,
            backgroundColor: 'transparent',
            transform: [{ scale }],
          },
        ]}
      >
        {/* The fill is its own layer so its opacity can animate out on uncheck
            (driving backgroundColor off the `checked` prop would snap it). */}
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: size / 2,
              backgroundColor: accent,
              opacity: bgOpacity,
            },
          ]}
        />
        <Animated.View style={{ transform: [{ scale: checkScale }] }}>
          <Ionicons name="checkmark" size={size * 0.6} color={theme.colors.onPrimary} />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
});
