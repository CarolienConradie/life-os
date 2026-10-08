import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';

import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

export interface DumbbellRow {
  key: string;
  label: string;
  planned?: number;
  usual: number;
}

interface DumbbellProps {
  rows: DumbbellRow[];
  unit: string;
}

const INSET = 7;
const ROW = 26;
/** Legend swatch: a dot, so its radius comes from its own size. */
const DOT = 9;

/**
 * Planned against actual, one step per row.
 *
 * Two dots joined by a line: the plan in neutral ink, what usually happens in
 * the accent. The length of the line is the overrun, so the steps that eat the
 * morning are visible without reading a number — and only the large ones are
 * labelled, because a figure on every row is a table pretending to be a chart.
 *
 * Rows stay in the routine's own order. Sorted by overrun they would rank the
 * steps, and naming a "slowest step" is picking a winner from a field.
 */
export function Dumbbell({ rows, unit }: DumbbellProps) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const max = Math.max(1, ...rows.flatMap((r) => [r.usual, r.planned ?? 0])) * 1.15;
  const x = (v: number) => INSET + (v / max) * (width - INSET * 2);

  return (
    <View>
      {rows.map((row) => {
        const over = row.planned !== undefined ? row.usual - row.planned : 0;
        return (
          <View
            key={row.key}
            style={styles.row}
            accessible
            accessibilityLabel={`${row.label}: usually ${row.usual} ${unit}${
              row.planned !== undefined ? `, planned ${row.planned}` : ''
            }`}
          >
            <Text variant="caption" color="textSecondary" numberOfLines={2} style={styles.label}>
              {row.label}
            </Text>
            <View style={styles.plot} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
              {width > 0 && (
                <Svg width={width} height={ROW}>
                  {row.planned !== undefined && (
                    <Line
                      x1={x(row.planned)}
                      x2={x(row.usual)}
                      y1={ROW / 2}
                      y2={ROW / 2}
                      stroke={theme.colors.border}
                      strokeWidth={2}
                    />
                  )}
                  {row.planned !== undefined && (
                    <Circle
                      cx={x(row.planned)}
                      cy={ROW / 2}
                      r={4.5}
                      fill={theme.colors.textFaint}
                      stroke={theme.colors.surface}
                      strokeWidth={2}
                    />
                  )}
                  <Circle
                    cx={x(row.usual)}
                    cy={ROW / 2}
                    r={4.5}
                    fill={theme.colors.accent}
                    stroke={theme.colors.surface}
                    strokeWidth={2}
                  />
                </Svg>
              )}
            </View>
            <Text
              variant="caption"
              color={over >= 3 ? 'textSecondary' : 'textFaint'}
              style={styles.value}
            >
              {over >= 3 ? `+${over}` : `${row.usual}`}
            </Text>
          </View>
        );
      })}
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: theme.colors.textFaint }]} />
          <Text variant="caption" color="textFaint">
            Planned
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: theme.colors.accent }]} />
          <Text variant="caption" color="textFaint">
            Usually takes ({unit})
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { width: '38%' },
  plot: { flex: 1, height: ROW },
  value: { width: 32, textAlign: 'right' },
  legend: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
});
