import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { FindingEstimate } from '@/utils';

import { RangeDot } from './RangeDot';

export interface ForestRow {
  key: string;
  label: string;
  /** Null when the row is still waiting for its evidence. */
  estimate: FindingEstimate | null;
  /** The value as written at the row's end: "86%", "5.3". */
  figure: string;
  /** Shown under the row when it is tapped open; the first is also what a
   *  screen reader announces after the figure. */
  details?: string[];
  /** Drawn quieter: context rather than the subject. */
  muted?: boolean;
  /** A mark for this row alone: a habit's reminder time. */
  reference?: number;
}

interface ForestPlotProps {
  rows: ForestRow[];
  /** Tick labels along the shared axis, as [value, label]. */
  ticks: [number, string][];
  /** The axis every row shares: required so the rows line up. */
  min: number;
  max: number;
  reference?: number;
  emptyLabel?: string;
}

const LABEL_WIDTH = '34%';
const FIGURE_WIDTH = 52;
const INSET = 7;

/**
 * Several estimates on one shared axis: the standard way to show many numbers
 * that each come with a range, and the reason this screen has one.
 *
 * Habits used to be a list of bars, each filled to its rate. A bar says "how
 * much"; it cannot say "how sure", so a habit logged on 14 of 29 days in two
 * long runs and one logged every other day drew the same bar. Here each row is
 * a dot and its range against the others: where the dot sits is the rate, how
 * long the line is says how much the data pins it down, and where two lines
 * overlap the two numbers cannot be told apart, which is exactly the rule the
 * weekday profile uses before naming a day.
 *
 * Rows are in the caller's order and never re-sorted by value. Sorting by rate
 * would turn a set of estimates into a league table, and a ranking is a score.
 */
export function ForestPlot({ rows, ticks, min, max, reference, emptyLabel }: ForestPlotProps) {
  const theme = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  const [axisWidth, setAxisWidth] = useState(0);
  const span = max - min || 1;

  if (rows.length === 0) {
    return (
      <Text variant="body" color="textMuted">
        {emptyLabel ?? 'Nothing to show in this window.'}
      </Text>
    );
  }

  return (
    <View>
      {rows.map((row, i) => {
        const expanded = open === row.key;
        const estimate = row.estimate ? { ...row.estimate, min, max } : null;
        return (
          <Pressable
            key={row.key}
            onPress={() => row.details?.length && setOpen(expanded ? null : row.key)}
            accessibilityRole={row.details?.length ? 'button' : undefined}
            accessibilityState={row.details?.length ? { expanded } : undefined}
            accessibilityLabel={[`${row.label}: ${row.figure}`, row.details?.[0]]
              .filter(Boolean)
              .join('. ')}
            style={[
              styles.row,
              i > 0 && {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.borderSoft,
              },
            ]}
          >
            <View style={styles.line}>
              {/* Two lines, not one: a habit's name is the person's own words,
                  and "Morning me…" is not a name anyone gave it. */}
              <Text variant="body" numberOfLines={2} style={styles.label}>
                {row.label}
              </Text>
              <View style={styles.plot}>
                {estimate ? (
                  <RangeDot
                    estimate={estimate}
                    reference={row.reference ?? reference}
                    muted={row.muted}
                  />
                ) : (
                  <Text variant="caption" color="textMuted">
                    waiting
                  </Text>
                )}
              </View>
              <Text
                variant="bodyStrong"
                color={row.estimate ? 'text' : 'textMuted'}
                style={styles.figure}
              >
                {row.figure}
              </Text>
            </View>
            {expanded &&
              row.details?.map((d) => (
                <Text key={d} variant="caption" color="textMuted" style={styles.detail}>
                  {d}
                </Text>
              ))}
          </Pressable>
        );
      })}

      {/* The shared axis, aligned to the plot column by the same widths. */}
      <View style={styles.line}>
        <View style={styles.label} />
        <View style={styles.plot} onLayout={(e) => setAxisWidth(e.nativeEvent.layout.width)}>
          {axisWidth > 0 &&
            ticks.map(([value, label]) => (
              <Text
                key={label}
                variant="caption"
                color="textMuted"
                style={[
                  styles.tick,
                  { left: INSET + ((value - min) / span) * (axisWidth - INSET * 2) - 20 },
                ]}
              >
                {label}
              </Text>
            ))}
        </View>
        <View style={styles.figure} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 44, paddingVertical: spacing.sm, gap: spacing.xs, justifyContent: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 22 },
  label: { width: LABEL_WIDTH },
  plot: { flex: 1, minHeight: 18, justifyContent: 'center' },
  figure: { width: FIGURE_WIDTH, textAlign: 'right' },
  detail: { lineHeight: 18 },
  tick: { position: 'absolute', top: 0, width: 40, textAlign: 'center' },
});
