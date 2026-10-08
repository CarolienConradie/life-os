import React, { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';

import { Text } from '@/components/Text';
import { useTheme } from '@/hooks/useTheme';
import type { FindingEstimate } from '@/utils';

interface RangeDotProps {
  estimate: FindingEstimate;
  /** Drawn quieter — a claim still waiting, or one that is context. */
  muted?: boolean;
  /** A reference value to mark on the axis: zero for a difference, a plan. */
  reference?: number;
  height?: number;
  /** Print the axis ends under the track — for a range drawn on its own,
   *  without a shared axis to read it against. */
  showEnds?: boolean;
}

/** Room either side so a dot at the end of the axis is not clipped in half. */
const INSET = 7;

/**
 * The unit of the whole screen: a value, and the range the data supports.
 *
 * Every number on Analytics used to arrive as a sentence — "logged on 24 of 28
 * days (86%), consistent with anywhere from 69% to 94%" — and the second half,
 * which is the half that matters, was the half nobody read. Drawn, the range is
 * the first thing seen: a short bar is a number the data pins down, a long one
 * is a number it barely does, and two habits at the same rate with different
 * bars stop looking alike.
 *
 * The band is the series hue at low opacity and the dot sits on top with a ring
 * in the surface colour, so it stays legible where it crosses the band's edge.
 * One hue throughout: the range is not a verdict, and a colour scale with green
 * and red in it would turn every one of these into one.
 */
export function RangeDot({ estimate, muted, reference, height = 22, showEnds }: RangeDotProps) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const span = estimate.max - estimate.min || 1;
  const x = (v: number) =>
    INSET +
    ((Math.min(Math.max(v, estimate.min), estimate.max) - estimate.min) / span) *
      (width - INSET * 2);
  const mid = height / 2;
  const ink = muted ? theme.colors.textFaint : theme.colors.accent;

  const track = (
    <View
      onLayout={onLayout}
      style={{ height }}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      {width > 0 && (
        <Svg width={width} height={height}>
          <Line
            x1={INSET}
            x2={width - INSET}
            y1={mid}
            y2={mid}
            stroke={theme.colors.borderSoft}
            strokeWidth={1}
          />
          {reference !== undefined && (
            <Line
              x1={x(reference)}
              x2={x(reference)}
              y1={mid - 7}
              y2={mid + 7}
              stroke={theme.colors.textFaint}
              strokeWidth={1}
            />
          )}
          <Rect
            x={x(estimate.low)}
            y={mid - 4}
            width={Math.max(2, x(estimate.high) - x(estimate.low))}
            height={8}
            rx={4}
            fill={ink}
            opacity={0.24}
          />
          <Circle
            cx={x(estimate.value)}
            cy={mid}
            r={5}
            fill={ink}
            stroke={theme.colors.surface}
            strokeWidth={2}
          />
        </Svg>
      )}
    </View>
  );
  if (!showEnds) return track;
  return (
    <View>
      {track}
      <View style={styles.ends}>
        <Text variant="caption" color="textFaint">
          {formatAxis(estimate.min, estimate.unit)}
        </Text>
        <Text variant="caption" color="textFaint">
          {formatAxis(estimate.max, estimate.unit)}
        </Text>
      </View>
    </View>
  );
}

/** An axis end in the estimate's own unit: "0%", "10", "+60 min". */
export function formatAxis(value: number, unit: FindingEstimate['unit']): string {
  const round = Math.round(value);
  switch (unit) {
    case 'percent':
      return `${Math.round(value * 100)}%`;
    case 'score':
      return `${round}`;
    case 'minutes':
      return `${round > 0 ? '+' : ''}${round} min`;
    case 'days':
      return `${round > 0 ? '+' : ''}${round} d`;
    case 'seconds':
      return `${round} s`;
    case 'clock':
      return clockOf(value);
  }
}

/** Minutes past midnight → "07:20". */
export function clockOf(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  ends: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: INSET },
});
