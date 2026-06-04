import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/useTheme';
import { haptic } from '@/utils/haptics';

interface ScaleSelectorProps {
  value: number; // 1–max
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  color?: string;
}

/**
 * A calm 1–N selector rendered as a row of segments that fill up to the chosen
 * value. Tapping a segment sets the value; the whole control is one gentle,
 * legible gesture target.
 */
export function ScaleSelector({ value, onChange, min = 1, max = 10, color }: ScaleSelectorProps) {
  const theme = useTheme();
  const accent = color ?? theme.colors.accent;
  const segments = Array.from({ length: max - min + 1 }, (_, i) => i + min);

  return (
    <View style={styles.row}>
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
  row: { flexDirection: 'row', gap: 5 },
  segmentHit: { flex: 1 },
  segment: { height: 12, borderRadius: 6, width: '100%' },
});
