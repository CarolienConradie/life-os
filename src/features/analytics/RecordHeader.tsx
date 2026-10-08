import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Finding, RecordDayKind } from '@/utils';

import { WaitBar } from './viz/WaitBar';

interface RecordHeaderProps {
  coverage: Finding | null;
  days: { date: string; kind: RecordDayKind }[];
  windowLabel: string;
}

/**
 * What every other number on the page stands on, at the top of the page.
 *
 * One figure — how much of the window was recorded — and one strip of the
 * window's days, coloured by what each one was. The strip is the point: a
 * coverage of 86% that is four scattered days is ordinary life, and the same
 * 86% as four days in a row is a week the instrument did not see. And since
 * migration 0049 a blank is not one thing: a day closed as "nothing to log" is
 * an answer, a day the app was never opened is an absence, and a day it was
 * opened and nothing said is silence. Those used to be the same grey cell.
 *
 * One hue for the days the record holds (recorded solid, closed as a tint of
 * it, since that too is an answer) and neutral ink for the two kinds of blank.
 * Nothing red: an empty day is a measurement, not a failure.
 *
 * The counts ride in the legend rather than in a paragraph under it: the strip
 * already shows where the blanks fell, and a sentence restating it in words
 * was the page being a report again.
 */
export function RecordHeader({ coverage, days, windowLabel }: RecordHeaderProps) {
  const theme = useTheme();
  const kinds = new Set(days.map((d) => d.kind));

  const cellStyle = (kind: RecordDayKind) => {
    switch (kind) {
      case 'recorded':
        return { backgroundColor: theme.colors.accent };
      // An outline in the accent: answered, and empty. A tint of the accent
      // read as dark grey on the dark theme — a blank, which is the one thing
      // a closed day is not.
      case 'closed':
        return {
          backgroundColor: 'transparent',
          borderWidth: 1.5,
          borderColor: theme.colors.accent,
        };
      case 'absent':
        return { backgroundColor: theme.colors.textMuted };
      case 'silent':
        return { backgroundColor: theme.colors.border };
      case 'unknown':
        return { backgroundColor: theme.colors.backgroundDim };
      case 'today':
        return {
          backgroundColor: 'transparent',
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: theme.colors.textFaint,
        };
    }
  };

  const LEGEND: [RecordDayKind, string][] = [
    ['recorded', 'Recorded'],
    ['closed', 'Closed, nothing to log'],
    ['absent', 'App not opened'],
    ['silent', 'Opened, nothing said'],
    ['unknown', 'Before the open log'],
    ['today', 'Today'],
  ];

  return (
    <Card padding={spacing.lg} style={styles.card}>
      <Text variant="caption" color="textMuted">
        The record · {windowLabel}
      </Text>

      {coverage?.ready ? (
        <View style={styles.hero}>
          <Text variant="display" style={styles.heroFigure}>
            {coverage.figure}
          </Text>
          <Text variant="body" color="textSecondary" style={styles.heroLabel}>
            of days have something recorded
          </Text>
        </View>
      ) : (
        <View style={styles.waiting}>
          <Text variant="subheading" color="textSecondary">
            {coverage?.blocked ?? 'Coverage against the window before needs more of the record.'}
          </Text>
          {coverage && !coverage.blocked && (
            <WaitBar n={coverage.n} needed={coverage.needed} unit={coverage.unit} />
          )}
        </View>
      )}

      {coverage?.precision && (
        <Text variant="caption" color="textMuted" style={styles.line}>
          {coverage.precision}
        </Text>
      )}

      <View
        style={styles.strip}
        accessible
        accessibilityLabel={`${days.length} days: ${LEGEND.filter(([k]) => kinds.has(k))
          .map(([k, label]) => `${days.filter((d) => d.kind === k).length} ${label.toLowerCase()}`)
          .join(', ')}`}
      >
        {days.map((d) => (
          <View key={d.date} style={[styles.cell, cellStyle(d.kind)]} />
        ))}
      </View>

      <View style={styles.legend}>
        {LEGEND.filter(([k]) => kinds.has(k)).map(([kind, label]) => (
          <View key={kind} style={styles.legendItem}>
            <View style={[styles.swatch, cellStyle(kind)]} />
            <Text variant="caption" color="textFaint">
              {label} · {days.filter((d) => d.kind === kind).length}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  hero: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: spacing.sm },
  // The one number the page leads with, larger than any other on it.
  heroFigure: { fontSize: 48, lineHeight: 52 },
  heroLabel: { flexShrink: 1 },
  waiting: { gap: spacing.sm },
  line: { lineHeight: 18 },
  strip: { flexDirection: 'row', gap: spacing['2xs'] },
  cell: { flex: 1, height: 18, borderRadius: 3 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing['md+'], rowGap: spacing.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  swatch: { width: 10, height: 10, borderRadius: 2 },
});
