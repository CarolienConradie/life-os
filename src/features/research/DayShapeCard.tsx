import React, { useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';

import { Card } from '@/components/Card';
import { SegmentedControl } from '@/components/SegmentedControl';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { DayShape, DayShapeMeasure, DayShapeTrack } from '@/utils';

const START_HOUR = 5;
const END_HOUR = 23;

interface DayShapeCardProps {
  shape: DayShape;
  measure: DayShapeMeasure;
  onMeasureChange: (m: DayShapeMeasure) => void;
  /** Hide the card's own measure switch. The Analytics screen owns one measure
   *  for the whole page, and two identical controls stacked on top of each
   *  other read as two different settings. */
  showMeasureControl?: boolean;
}

/**
 * One day, flattened: morning check-in, momentary check-ins and evening
 * check-in on a shared time-of-day axis, pooled across the window.
 *
 * Answers the question no other view can — how a measure *moves through* a day,
 * rather than what it averaged over one. Faint dots are the individual
 * observations; the line is the mean per two-hour bucket, which is the typical
 * arc rather than any particular day.
 *
 * **Scales are never forced together.** Mood, energy and stress are all 1–10 on
 * every surface since migration 0041, so the three points of the day share one
 * axis. Check-ins predating that are on a 1–5 mood scale and get their own
 * track rather than being rescaled: multiplying by two lands values only on
 * 2/4/6/8/10 and inflates the variance, the defect that put quantised numbers
 * into the old wellness rows. Check-in energy and stress from before 0041 are
 * dropped entirely — they were never asked, and every row holds a hardcoded 5.
 */
export function DayShapeCard({
  shape,
  measure,
  onMeasureChange,
  showMeasureControl = true,
}: DayShapeCardProps) {
  const theme = useTheme();

  const total = shape.tracks.reduce((n, t) => n + t.points.length, 0);

  return (
    <Card padding={16} style={styles.card}>
      <View>
        <Text variant="bodyStrong">Through the day</Text>
        <Text variant="caption" color="textMuted">
          {total === 0
            ? 'No observations in this window yet'
            : `${total} observations across ${shape.days} ${shape.days === 1 ? 'day' : 'days'}`}
        </Text>
      </View>

      {showMeasureControl && (
        <SegmentedControl<DayShapeMeasure>
          value={measure}
          onChange={onMeasureChange}
          segments={[
            { value: 'mood', label: 'Mood' },
            { value: 'energy', label: 'Energy' },
            { value: 'stress', label: 'Stress' },
          ]}
        />
      )}

      {!shape.sharedScale && (
        <View style={[styles.note, { backgroundColor: theme.colors.backgroundDim }]}>
          <Text variant="caption" color="textMuted">
            Some check-ins in this window predate mood being asked on 1–10 and were answered on the
            older 1–5 scale. They are drawn separately rather than converted, so no number is
            invented. This split disappears once those days fall out of the window.
          </Text>
        </View>
      )}

      {shape.tracks.map((track) => (
        <TrackChart key={track.key} track={track} showAxis={!shape.sharedScale} />
      ))}

      <View style={styles.legend}>
        <LegendDot color={theme.colors.accent} label="Morning" />
        <LegendDot color={theme.colors.info} label="Check-in" />
        <LegendDot color={theme.colors.warning} label="Evening" />
      </View>
    </Card>
  );
}

function TrackChart({ track, showAxis }: { track: DayShapeTrack; showAxis: boolean }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const height = 130;
  const padX = 6;
  const padY = 10;

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const innerW = Math.max(1, width - padX * 2);
  const innerH = height - padY * 2;
  const span = track.scaleMax - track.scaleMin || 1;

  const xFor = (hour: number) =>
    padX +
    ((Math.min(END_HOUR, Math.max(START_HOUR, hour)) - START_HOUR) / (END_HOUR - START_HOUR)) *
      innerW;
  const yFor = (v: number) => padY + (1 - (v - track.scaleMin) / span) * innerH;

  const colorFor = (source: string) =>
    source === 'morning'
      ? theme.colors.accent
      : source === 'evening'
        ? theme.colors.warning
        : theme.colors.info;

  const meanLine = track.buckets
    .filter((b) => b.hour >= START_HOUR && b.hour <= END_HOUR)
    .map((b) => `${xFor(b.hour)},${yFor(b.mean)}`)
    .join(' ');

  return (
    <View style={styles.track}>
      {showAxis && (
        <Text variant="caption" color="textFaint">
          {track.label}
        </Text>
      )}
      <View onLayout={onLayout} style={{ height }}>
        {width > 0 && (
          <Svg width={width} height={height}>
            {/* Midday reference — the axis is a clock, so it needs a landmark. */}
            <Line
              x1={xFor(12)}
              y1={padY}
              x2={xFor(12)}
              y2={height - padY}
              stroke={theme.colors.border}
              strokeWidth={1}
              strokeDasharray="3 4"
            />
            {track.points.length === 0 ? null : (
              <>
                {/* Individual observations, kept visible under the mean so the
                    spread of a day is never hidden by its average. */}
                {track.points.map((p, i) => (
                  <Circle
                    key={`${p.date}-${p.source}-${i}`}
                    cx={xFor(p.hour)}
                    cy={yFor(p.value)}
                    r={p.approximateTime ? 2 : 3}
                    fill={colorFor(p.source)}
                    opacity={p.approximateTime ? 0.28 : 0.5}
                  />
                ))}
                {track.buckets.length > 1 && (
                  <Polyline
                    points={meanLine}
                    fill="none"
                    stroke={theme.colors.textSecondary}
                    strokeWidth={2}
                  />
                )}
              </>
            )}
          </Svg>
        )}
      </View>
      <View style={styles.axis}>
        {[6, 12, 18, 22].map((h) => (
          <Text key={h} variant="caption" color="textFaint">
            {h}:00
          </Text>
        ))}
      </View>
    </View>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text variant="caption" color="textFaint">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.lg },
  note: { padding: spacing.md, borderRadius: radius.sm },
  track: { gap: spacing['xs+'] },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  legend: { flexDirection: 'row', gap: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  // A dot's radius comes from its own height, not the scale — see `radius.xs`.
  dot: { width: spacing.sm, height: spacing.sm, borderRadius: spacing.xs },
});
