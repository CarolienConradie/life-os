import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { haptic } from '@/utils/haptics';

interface ScaleSelectorProps {
  value: number; // 1–max
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  color?: string;
  /** Optional label for assistive tech (e.g. "Energy"). */
  label?: string;
}

/**
 * A calm 1–N selector rendered as a row of segments that fill up to the chosen
 * value. Tapping a segment sets the value; the whole control is one gentle,
 * legible gesture target.
 */
export function ScaleSelector({
  value,
  onChange,
  min = 1,
  max = 10,
  color,
  label,
}: ScaleSelectorProps) {
  const theme = useTheme();
  const accent = color ?? theme.colors.accent;
  const segments = Array.from({ length: max - min + 1 }, (_, i) => i + min);

  return (
    <View
      style={styles.row}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value }}
    >
      {segments.map((n) => {
        const filled = n <= value;
        return (
          <Pressable
            key={n}
            onPress={() => {
              haptic.select();
              onChange(n);
            }}
            style={styles.segmentHit}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={`${label ? label + ' ' : ''}${n} of ${max}`}
            accessibilityState={{ selected: n === value }}
            aria-pressed={n === value}
          >
            <View
              style={[
                styles.segment,
                {
                  backgroundColor: filled ? accent : theme.colors.backgroundDim,
                  opacity: filled ? 0.4 + 0.6 * ((n - min + 1) / (max - min + 1)) : 1,
                },
              ]}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.xs },
  // The bar stays 12px; the thing you press is 24. Ten segments sit shoulder to
  // shoulder, so the "small targets are fine if they're far apart" allowance
  // does not apply here — each one has to be big enough on its own. `hitSlop`
  // is no help: react-native-web ignores it.
  segmentHit: { flex: 1, minHeight: 24, justifyContent: 'center' },
  segment: { height: 12, borderRadius: radius.full, width: '100%' },
});
