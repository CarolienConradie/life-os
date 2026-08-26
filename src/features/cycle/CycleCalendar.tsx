import React, { useMemo, useState } from 'react';
import { DimensionValue, Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { CYCLE_MARKER_COLORS, PHASE_BY_ID } from '@/constants/cycle';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { selectSortedPeriods, useCycleStore } from '@/store/cycleStore';
import type { CyclePhase, ISODateString, PeriodEntry } from '@/types';
import {
  addDays,
  averageCycleLength,
  averagePeriodLength,
  phaseOnDate,
  todayISO,
  toISODate,
} from '@/utils';

interface CycleCalendarProps {
  onPressDay?: (date: ISODateString, entry: PeriodEntry | null) => void;
}

type DayMark = 'period' | 'predicted-period' | 'ovulation' | 'fertile';

interface DayCell {
  date: ISODateString;
  inMonth: boolean;
  isToday: boolean;
  phase: CyclePhase | null;
  mark: DayMark | null;
  entry: PeriodEntry | null;
}

/**
 * Clue-style monthly calendar. Each day is dotted by:
 *  • logged period days (filled rose dot)
 *  • predicted period days (outlined rose dot)
 *  • predicted ovulation day (filled amber dot)
 *  • fertile window (soft amber ring)
 *  • current phase tint (background colour)
 */
export function CycleCalendar({ onPressDay }: CycleCalendarProps) {
  const theme = useTheme();
  const periods = useCycleStore(selectSortedPeriods);
  const [monthOffset, setMonthOffset] = useState(0);

  const monthStart = useMemo(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + monthOffset);
    return d;
  }, [monthOffset]);

  const monthLabel = useMemo(
    () => monthStart.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
    [monthStart],
  );

  const cells = useMemo(() => buildMonthCells(monthStart, periods), [monthStart, periods]);

  const weekdays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  return (
    <Card padding={16}>
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          size={18}
          onPress={() => setMonthOffset((v) => v - 1)}
          accessibilityLabel="Previous month"
        />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text variant="bodyStrong">{monthLabel}</Text>
        </View>
        <IconButton
          icon="chevron-forward"
          size={18}
          onPress={() => setMonthOffset((v) => v + 1)}
          accessibilityLabel="Next month"
        />
      </View>

      <View style={styles.weekRow}>
        {weekdays.map((w, i) => (
          <View key={i} style={styles.weekCell}>
            <Text variant="caption" color="textFaint" style={{ fontWeight: '600' }}>
              {w}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((cell) => (
          <DayButton
            key={cell.date}
            cell={cell}
            onPress={() => onPressDay?.(cell.date, cell.entry)}
          />
        ))}
      </View>

      <View style={[styles.legend, { borderTopColor: theme.colors.borderSoft }]}>
        <LegendItem color={CYCLE_MARKER_COLORS.period} label="Period" />
        <LegendItem color={CYCLE_MARKER_COLORS.period} label="Predicted" outlined />
        <LegendItem color={CYCLE_MARKER_COLORS.ovulation} label="Ovulation" />
        <LegendItem color={CYCLE_MARKER_COLORS.ovulation} label="Fertile" ring />
      </View>
    </Card>
  );
}

function DayButton({ cell, onPress }: { cell: DayCell; onPress: () => void }) {
  const theme = useTheme();
  const phaseMeta = cell.phase ? PHASE_BY_ID[cell.phase] : null;
  const day = parseInt(cell.date.slice(-2), 10);

  const isPeriod = cell.mark === 'period';
  const isPredicted = cell.mark === 'predicted-period';
  const isOvulation = cell.mark === 'ovulation';
  const isFertile = cell.mark === 'fertile';

  // Background tint by phase (very subtle), only on in-month days
  const bgTint =
    cell.inMonth && phaseMeta ? phaseMeta.color + (cell.isToday ? '33' : '14') : 'transparent';

  const dotColor =
    isPeriod || isPredicted
      ? CYCLE_MARKER_COLORS.period
      : isOvulation
        ? CYCLE_MARKER_COLORS.ovulation
        : null;
  const ringColor = isFertile && !isOvulation ? CYCLE_MARKER_COLORS.ovulation : null;

  return (
    <Pressable
      onPress={cell.inMonth ? onPress : undefined}
      style={({ pressed }) => [
        styles.cell,
        {
          backgroundColor: bgTint,
          borderColor: cell.isToday ? theme.colors.accent : 'transparent',
        },
        pressed && cell.inMonth && { opacity: 0.7 },
      ]}
    >
      <Text
        variant="caption"
        style={{
          color: !cell.inMonth
            ? theme.colors.textFaint
            : cell.isToday
              ? theme.colors.accentDeep
              : theme.colors.text,
          fontWeight: cell.isToday ? '700' : '500',
        }}
      >
        {day}
      </Text>
      {(dotColor || ringColor) && (
        <View
          style={[
            styles.dot,
            dotColor
              ? {
                  backgroundColor: isPredicted ? 'transparent' : dotColor,
                  borderColor: dotColor,
                  borderWidth: 1,
                }
              : {
                  borderColor: ringColor as string,
                  borderWidth: 1,
                },
          ]}
        />
      )}
    </Pressable>
  );
}

function LegendItem({
  color,
  label,
  outlined,
  ring,
}: {
  color: string;
  label: string;
  outlined?: boolean;
  ring?: boolean;
}) {
  return (
    <View style={styles.legendItem}>
      <View
        style={[
          styles.legendDot,
          {
            backgroundColor: outlined || ring ? 'transparent' : color,
            borderColor: color,
            borderWidth: outlined || ring ? 1 : 0,
            borderRadius: ring ? 5 : 3,
          },
        ]}
      />
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
    </View>
  );
}

function buildMonthCells(monthStart: Date, periods: PeriodEntry[]): DayCell[] {
  const today = todayISO();
  const avgCycle = averageCycleLength(periods);
  const avgPeriod = averagePeriodLength(periods);

  const periodDays = new Map<ISODateString, PeriodEntry>();
  for (const p of periods) {
    const end = p.endDate ?? addDays(p.startDate, avgPeriod - 1);
    let cur = p.startDate;
    while (cur <= end) {
      periodDays.set(cur, p);
      cur = addDays(cur, 1);
    }
  }

  // Predict future periods + ovulations from the last logged
  const predicted = new Set<ISODateString>();
  const ovulationDays = new Set<ISODateString>();
  const fertileDays = new Set<ISODateString>();

  const last = periods[0];
  if (last) {
    // project forward up to 3 cycles
    for (let i = 1; i <= 3; i++) {
      const nextStart = addDays(last.startDate, avgCycle * i);
      for (let d = 0; d < avgPeriod; d++) {
        predicted.add(addDays(nextStart, d));
      }
      const ovulation = addDays(nextStart, -14);
      ovulationDays.add(ovulation);
      for (let d = -5; d <= 1; d++) {
        fertileDays.add(addDays(ovulation, d));
      }
    }
    // also for current cycle
    const ovulationCurrent = addDays(addDays(last.startDate, avgCycle), -14);
    ovulationDays.add(ovulationCurrent);
    for (let d = -5; d <= 1; d++) {
      fertileDays.add(addDays(ovulationCurrent, d));
    }
  }

  // Find Monday-start of the week containing the 1st of the month
  const firstDay = new Date(monthStart);
  const dayOfWeek = (firstDay.getDay() + 6) % 7; // Mon=0..Sun=6
  const gridStart = new Date(firstDay);
  gridStart.setDate(firstDay.getDate() - dayOfWeek);

  const cells: DayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    const iso = toISODate(d);
    const inMonth = d.getMonth() === monthStart.getMonth();
    const entry = periodDays.get(iso) ?? null;
    let mark: DayMark | null = null;
    if (entry) mark = 'period';
    else if (predicted.has(iso)) mark = 'predicted-period';
    else if (ovulationDays.has(iso)) mark = 'ovulation';
    else if (fertileDays.has(iso)) mark = 'fertile';

    const phase = inMonth ? phaseOnDate(iso, periods, avgCycle, avgPeriod) : null;

    cells.push({
      date: iso,
      inMonth,
      isToday: iso === today,
      phase,
      mark,
      entry,
    });
  }
  return cells;
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  weekRow: { flexDirection: 'row', marginBottom: spacing['xs+'] },
  weekCell: { flex: 1, alignItems: 'center', paddingVertical: spacing.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: {
    width: `${100 / 7}%` as DimensionValue,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: 1.5,
    gap: spacing['2xs'],
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing['md+'],
    paddingTop: spacing.md,
    marginTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing['xs+'] },
  legendDot: { width: 8, height: 8 },
});
