import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/hooks/useTheme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { haptic } from '@/utils/haptics';

interface CheckboxProps {
  checked: boolean;
  onToggle: () => void;
  color?: string;
  size?: number;
}

/** Rounded check control with a soft fill and a gentle pop when it's checked. */
export function Checkbox({ checked, onToggle, color, size = 26 }: CheckboxProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const accent = color ?? theme.colors.accent;

  const scale = useRef(new Animated.Value(1)).current;
  const wasChecked = useRef(checked);

  useEffect(() => {
    if (checked !== wasChecked.current) {
      wasChecked.current = checked;
      if (checked && !reduced) {
        Animated.sequence([
          Animated.timing(scale, { toValue: 1.18, duration: 110, useNativeDriver: true }),
          Animated.spring(scale, { toValue: 1, friction: 4, tension: 140, useNativeDriver: true }),
        ]).start();
      }
    }
  }, [checked, reduced, scale]);

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      hitSlop={10}
      onPress={() => {
        if (!checked) haptic.success();
        else haptic.light();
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
            backgroundColor: checked ? accent : 'transparent',
            borderColor: checked ? accent : theme.colors.border,
            transform: [{ scale }],
          },
        ]}
      >
        {checked && <Ionicons name="checkmark" size={size * 0.6} color={theme.colors.onPrimary} />}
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
