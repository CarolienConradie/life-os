import React, { useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Rect } from 'react-native-svg';

import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

import { Text } from './Text';

export interface LineSeries {
  values: (number | null)[];
  color: string;
}

interface LineChartProps {
  series: LineSeries[];
  min?: number;
  max?: number;
  height?: number;
  labels?: string[];
  /**
   * A horizontal band behind the lines — where a summary of them plausibly
   * sits, with a line at its centre. Drawn first, so the data stays on top.
   */
  band?: { low: number; high: number; mid: number; color: string };
}

/**
 * A calm multi-series line chart over react-native-svg. Values are plotted on a
 * shared [min, max] domain; gaps (nulls) break the line. Used for mood over
 * time and the mood-vs-productivity overlay.
 */
export function LineChart({
  series,
  min = 0,
  max = 1,
  height = 120,
  labels,
  band,
}: LineChartProps) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const padX = 4;
  const padY = 8;
  const innerW = Math.max(1, width - padX * 2);
  const innerH = height - padY * 2;
  const span = max - min || 1;

  const count = series[0]?.values.length ?? 0;
  const xFor = (i: number) => (count <= 1 ? width / 2 : padX + (i / (count - 1)) * innerW);
  const yFor = (v: number) => padY + (1 - Math.max(0, Math.min(1, (v - min) / span))) * innerH;

  /** Split a series into contiguous non-null runs of [x,y] points. */
  function runs(values: (number | null)[]): { x: number; y: number }[][] {
    const out: { x: number; y: number }[][] = [];
    let cur: { x: number; y: number }[] = [];
    values.forEach((v, i) => {
      if (v == null) {
        if (cur.length) out.push(cur);
        cur = [];
      } else {
        cur.push({ x: xFor(i), y: yFor(v) });
      }
    });
    if (cur.length) out.push(cur);
    return out;
  }

  return (
    <View>
      <View onLayout={onLayout} style={{ height }}>
        {width > 0 && (
          <Svg width={width} height={height}>
            {/* baseline grid */}
            {[0.5].map((g) => (
              <Line
                key={g}
                x1={padX}
                x2={width - padX}
                y1={padY + (1 - g) * innerH}
                y2={padY + (1 - g) * innerH}
                stroke={theme.colors.borderSoft}
                strokeWidth={1}
              />
            ))}
            {band && (
              <>
                <Rect
                  x={padX}
                  width={innerW}
                  y={yFor(band.high)}
                  height={Math.max(1, yFor(band.low) - yFor(band.high))}
                  fill={band.color}
                  opacity={0.16}
                />
                <Line
                  x1={padX}
                  x2={width - padX}
                  y1={yFor(band.mid)}
                  y2={yFor(band.mid)}
                  stroke={band.color}
                  strokeWidth={1}
                  opacity={0.7}
                />
              </>
            )}
            {series.map((s, si) =>
              runs(s.values).map((run, ri) => (
                <React.Fragment key={`${si}-${ri}`}>
                  {run.length > 1 && (
                    <Polyline
                      points={run.map((p) => `${p.x},${p.y}`).join(' ')}
                      fill="none"
                      stroke={s.color}
                      strokeWidth={2.5}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  )}
                  {run.map((p, pi) => (
                    <Circle
                      key={pi}
                      cx={p.x}
                      cy={p.y}
                      r={run.length === 1 ? 3 : 2.5}
                      fill={s.color}
                    />
                  ))}
                </React.Fragment>
              )),
            )}
          </Svg>
        )}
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
  labels: { flexDirection: 'row', marginTop: spacing['xs+'] },
  label: { flex: 1, textAlign: 'center' },
});
