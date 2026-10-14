import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { HabitIcon } from '@/components/HabitIcon';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Habit, ISODateString } from '@/types';
import { buildHabitHistory, type HabitDayCell, type HabitHistoryRow, shortWeekday } from '@/utils';

const DAYS = 14;

interface HabitHistoryTableProps {
  habits: Habit[];
  today: ISODateString;
}

/**
 * Every habit's fortnight on one grid — a row per habit, a column per day.
 *
 * The day cards below answer "what did I do on Tuesday". They cannot answer
 * "how is this habit going", because one habit's fortnight is spread across
 * fourteen of them. Here the shape of a habit is one glance: a solid run, a
 * ragged patch, a clean stop.
 *
 * ── Reading the cells ───────────────────────────────────────────────────────
 *
 * The four ways a day can be blank are drawn differently on purpose, because
 * they mean different things (see `buildHabitHistory`):
 *
 *   - filled       — done, in the habit's own colour
 *   - half-filled  — logged, but short of a multi-count target
 *   - outlined     — today, still open
 *   - dashed       — explicitly skipped: a decision, not an absence
 *   - dim          — scheduled, past, nothing recorded
 *   - empty        — not scheduled. Not a miss, and in no denominator.
 *
 * The last one is why the ratio on the right reads "4 of 6" and not "4 of 14".
 * Weekly habits show days completed instead of a ratio, since no single day was
 * ever owed.
 *
 * Nothing here is coloured as good or bad. It is a record, and during baseline a
 * record that praises or warns would change the behaviour it is recording.
 */
export function HabitHistoryTable({ habits, today }: HabitHistoryTableProps) {
  const theme = useTheme();
  const { dates, rows } = buildHabitHistory(habits, DAYS, today);

  if (rows.length === 0) return null;

  return (
    <Card padding={16} style={styles.card}>
      <View style={styles.header}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          Habits
        </Text>
        <Text variant="caption" color="textFaint">
          Last {DAYS} days
        </Text>
      </View>

      <View style={styles.axis}>
        <View style={styles.labelColumn} />
        <View style={styles.track}>
          {dates.map((date) => (
            <Text key={date} variant="caption" color="textFaint" style={styles.axisDay}>
              {shortWeekday(date).charAt(0)}
            </Text>
          ))}
        </View>
        <View style={styles.summaryColumn} />
      </View>

      {rows.map((row) => (
        <HabitRow key={row.habit.id} row={row} />
      ))}

      <View style={styles.legend}>
        <LegendSwatch label="Done" tone={{ backgroundColor: theme.colors.textSecondary }} />
        <LegendSwatch
          label="Skipped"
          tone={{
            borderColor: theme.colors.textFaint,
            borderWidth: 1,
            borderStyle: 'dashed',
          }}
        />
        <LegendSwatch label="Missed" tone={{ backgroundColor: theme.colors.backgroundDim }} />
        <LegendSwatch label="Not scheduled" tone={{}} />
        {rows.some((r) => r.cells.some((c) => c.noted)) && (
          <View style={styles.legendItem}>
            <View style={[styles.legendNote, { backgroundColor: theme.colors.text }]} />
            <Text variant="caption" color="textFaint">
              Note
            </Text>
          </View>
        )}
      </View>
    </Card>
  );
}

function HabitRow({ row }: { row: HabitHistoryRow }) {
  const theme = useTheme();
  const { habit, cells, adherence, completed, scheduled, streak } = row;

  const notes = cells.filter((c) => c.noted).length;
  // The grid is drawn for the eye; a screen reader gets the row in a sentence.
  const spoken = [
    habit.name,
    adherence == null ? `${completed} days logged` : `${completed} of ${scheduled} scheduled days`,
    streak > 0 ? `a run of ${streak}` : null,
    notes > 0 ? `${notes} ${notes === 1 ? 'note' : 'notes'}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={styles.row} accessible accessibilityLabel={`${spoken}, last 14 days`}>
      <View style={styles.labelColumn}>
        <HabitIcon icon={habit.icon} size={13} color={theme.colors.textMuted} />
        <Text variant="caption" color="textSecondary" numberOfLines={1} style={{ flex: 1 }}>
          {habit.name}
          {habit.archived ? (
            <Text variant="caption" color="textFaint">
              {' · archived'}
            </Text>
          ) : null}
        </Text>
      </View>

      <View style={styles.track}>
        {cells.map((cell) => (
          <View key={cell.date} style={styles.cellWrap}>
            <DayCell cell={cell} color={habit.color} />
            {/* A note on the day: its text is in the day cards below. */}
            {cell.noted && (
              <View
                style={[
                  styles.noteMark,
                  { backgroundColor: theme.colors.text, borderColor: theme.colors.surface },
                ]}
              />
            )}
          </View>
        ))}
      </View>

      <View style={styles.summaryColumn}>
        <Text variant="caption" color="textMuted" style={styles.summaryValue}>
          {adherence == null ? `${completed}d` : `${completed}/${scheduled}`}
        </Text>
        {streak > 0 && (
          <Text variant="caption" color="textFaint" style={styles.summaryValue}>
            {streak} run
          </Text>
        )}
      </View>
    </View>
  );
}

function DayCell({ cell, color }: { cell: HabitDayCell; color: string }) {
  const theme = useTheme();

  switch (cell.status) {
    case 'done':
      return <View style={[styles.cell, { backgroundColor: color }]} />;
    case 'partial':
      // Drawn as the fraction actually logged, so a 1-of-3 day never reads as
      // a finished one — nor as a blank.
      return (
        <View style={[styles.cell, { backgroundColor: theme.colors.backgroundDim }]}>
          <View
            style={[
              styles.partialFill,
              { backgroundColor: color, height: `${(cell.count / cell.target) * 100}%` },
            ]}
          />
        </View>
      );
    case 'excused':
    case 'missed-owned':
      return (
        <View
          style={[
            styles.cell,
            {
              borderColor: theme.colors.textFaint,
              borderWidth: 1,
              borderStyle: 'dashed',
            },
          ]}
        />
      );
    case 'open':
      return <View style={[styles.cell, { borderColor: color, borderWidth: 1 }]} />;
    case 'missed':
      return <View style={[styles.cell, { backgroundColor: theme.colors.backgroundDim }]} />;
    case 'unscheduled':
      return <View style={styles.cell} />;
  }
}

function LegendSwatch({ label, tone }: { label: string; tone: object }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, tone]} />
      <Text variant="caption" color="textFaint">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing['sm+'] },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  axis: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  axisDay: { flex: 1, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  labelColumn: {
    width: 96,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  track: { flex: 1, flexDirection: 'row', gap: spacing['2xs'] },
  cellWrap: { flex: 1 },
  noteMark: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 6,
    height: 6,
    borderRadius: 3,
    borderWidth: 1,
  },
  legendNote: { width: 6, height: 6, borderRadius: 3 },
  // Fills its wrapper, which takes the column's share of the track.
  cell: {
    width: '100%',
    height: 18,
    borderRadius: radius.xs,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  partialFill: { width: '100%' },
  summaryColumn: { width: 44, alignItems: 'flex-end' },
  summaryValue: { textAlign: 'right' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  legendSwatch: { width: 10, height: 10, borderRadius: 3 },
});
