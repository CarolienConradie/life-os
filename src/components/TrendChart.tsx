import React from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

import { Text } from './Text';

interface TrendChartProps {
  values: (number | null)[];
  max?: number;
  color?: string;
  height?: number;
  labels?: string[];
}

/** A calm mini bar chart for short trends (e.g. a week of mood). */
export function TrendChart({ values, max = 10, color, height = 64, labels }: TrendChartProps) {
  const theme = useTheme();
  const accent = color ?? theme.colors.accent;

  return (
    <View>
      <View style={[styles.bars, { height }]}>
        {values.map((v, i) => {
          const ratio = v == null ? 0 : Math.max(0.06, Math.min(1, v / max));
          return (
            <View key={i} style={styles.col}>
              <View style={styles.track}>
                <View
                  style={[
                    styles.bar,
                    {
                      height: `${ratio * 100}%`,
                      backgroundColor: v == null ? theme.colors.backgroundDim : accent,
                      opacity: v == null ? 1 : 0.5 + 0.5 * ratio,
                    },
                  ]}
                />
              </View>
            </View>
          );
        })}
      </View>
      {labels && (
        <View style={styles.labels}>
          {labels.map((l, i) => (
            <Text key={i} variant="caption" color="textFaint" style={styles.label}>
              {l}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing['xs+'] },
  col: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  track: {
    height: '100%',
    justifyContent: 'flex-end',
    borderRadius: radius.xs,
    overflow: 'hidden',
  },
  bar: { width: '100%', borderRadius: radius.xs, minHeight: 4 },
  labels: { flexDirection: 'row', gap: spacing['xs+'], marginTop: spacing['xs+'] },
  label: { flex: 1, textAlign: 'center' },
});
