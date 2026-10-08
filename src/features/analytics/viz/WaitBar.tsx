import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

interface WaitBarProps {
  n: number;
  needed: number;
  unit: string;
}

/**
 * A claim still waiting for its evidence, drawn as progress toward the gate.
 *
 * Neutral ink only — the fill is how much of the evidence exists, which is a
 * fact about the dataset, not a score. Paired with the count in words, so the
 * bar is never the only place the number lives.
 */
export function WaitBar({ n, needed, unit }: WaitBarProps) {
  const theme = useTheme();
  const share = Math.min(1, n / Math.max(1, needed));
  return (
    <View style={styles.wrap}>
      <View style={[styles.track, { backgroundColor: theme.colors.borderSoft }]}>
        <View
          style={[
            styles.fill,
            { width: `${Math.max(3, share * 100)}%`, backgroundColor: theme.colors.textFaint },
          ]}
        />
      </View>
      <Text variant="caption" color="textFaint">
        {n} of {needed} {unit}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  track: { height: 8, borderRadius: radius.xs, overflow: 'hidden' },
  fill: { height: 8, borderRadius: radius.xs },
});
