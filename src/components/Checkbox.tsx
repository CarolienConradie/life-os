import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet } from 'react-native';

import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/hooks/useTheme';
import { USE_NATIVE_DRIVER } from '@/utils/animation';
import { haptic } from '@/utils/haptics';

interface CheckboxProps {
  checked: boolean;
  onToggle: () => void;
  color?: string;
  size?: number;
  /** Suppress the built-in tap haptic. Callers that fire their own completion
   *  feedback (e.g. HabitStepper, whose parents own the haptic) set this to
   *  avoid double-vibration. Defaults to true. */
  haptics?: boolean;
}

/** Rounded check control with a soft fill, scale-pop on check, and
 *  a subtle icon rotation for extra satisfaction. */
export function Checkbox({ checked, onToggle, color, size = 26, haptics = true }: CheckboxProps) {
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
                duration: 180,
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
                duration: 150,
                easing: Easing.back(1.7),
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
            ]),
            Animated.timing(bgOpacity, { toValue: 1, duration: 200, useNativeDriver: false }),
          ]).start();
        } else {
          Animated.parallel([
            Animated.timing(scale, {
              toValue: 0.92,
              duration: 120,
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(checkScale, {
              toValue: 0,
              duration: 90,
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(bgOpacity, { toValue: 0, duration: 160, useNativeDriver: false }),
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
      accessibilityState={{ checked }}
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
            borderColor: checked ? accent : theme.colors.border,
            backgroundColor: checked ? accent : 'transparent',
            transform: [{ scale }],
          },
        ]}
      >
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
