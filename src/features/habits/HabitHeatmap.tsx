import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { HABIT_CATEGORY_BY_ID } from '@/constants/habits';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Habit, ISODateString } from '@/types';
import {
  addDays,
  completionsOn,
  formatDate,
  habitStart,
  isOverOn,
  isPausedOn,
  isQuitHabit,
  isScheduledOn,
  isSpanCadence,
  skipOn,
  slipsOn,
  slipsWord,
  todayISO,
  weekStartISO,
} from '@/utils';

interface HabitHeatmapProps {
  habit: Habit;
  weeks?: number;
  /** Open a day to log, skip or clear it. Cells are read-only without it. */
  onDayPress?: (date: ISODateString) => void;
}

type CellKind =
  | 'logged'
  | 'skipped'
  | 'paused'
  | 'blank'
  | 'notDue'
  | 'before'
  | 'future'
  // Quit habits: a day past the allowance, and one with slips inside it.
  | 'over'
  | 'within';

/** What a day was, for drawing. A day the habit wasn't asked for is not a
 *  blank day, and used to look exactly like one. */
function cellKind(habit: Habit, date: ISODateString, today: ISODateString): CellKind {
  if (date > today) return 'future';
  if (date < habitStart(habit)) return 'before';
  if (isQuitHabit(habit)) {
    if (isOverOn(habit, date)) return 'over';
    return slipsOn(habit, date) > 0 ? 'within' : 'blank';
  }
  if (completionsOn(habit, date) > 0) return 'logged';
  if (skipOn(habit, date)) return 'skipped';
  if (isPausedOn(habit, date)) return 'paused';
  if (!isSpanCadence(habit.cadence) && !isScheduledOn(habit, date)) return 'notDue';
  return 'blank';
}

const KIND_WORDS: Record<CellKind, string> = {
  logged: 'logged',
  skipped: 'skipped',
  paused: 'paused',
  blank: 'nothing recorded',
  notDue: 'not due',
  before: 'before the habit existed',
  future: 'still to come',
  over: 'over the allowance',
  within: 'within the allowance',
};

/** What a cell says to a screen reader, a quit habit's day is its slips,
 *  and that there is a note, which the cell's look does not show. */
function cellWords(habit: Habit, date: ISODateString, kind: CellKind): string {
  const words = cellState(habit, date, kind);
  return habit.notes?.[date] ? `${words}, with a note` : words;
}

function cellState(habit: Habit, date: ISODateString, kind: CellKind): string {
  if (!isQuitHabit(habit) || kind === 'before' || kind === 'future') return KIND_WORDS[kind];
  const n = slipsOn(habit, date);
  if (n === 0) return 'no slip recorded';
  return (habit.allowance ?? 0) > 0
    ? `${slipsWord(n)}, ${KIND_WORDS[kind]}`
    : `${slipsWord(n)} recorded`;
}

/**
 * A calendar of the habit: columns are weeks (oldest → now), rows are weekdays
 * (Mon → Sun), and the way into any past day.
 *
 * Four looks, so the record reads without a key: logged in the habit's colour,
 * deeper for more of the day's target; a blank due day in grey; a skip as a
 * dashed outline (a decision, not a gap); a day it wasn't due as a faint
 * outline. Tap any day from the habit's first to today to log it, take one
 * off, skip it or clear it.
 *
 * Thirteen weeks at a time, paged, rather than a year squeezed into a phone's
 * width: a cell has to stay big enough to tap.
 */
export function HabitHeatmap({ habit, weeks = 13, onDayPress }: HabitHeatmapProps) {
  const theme = useTheme();
  const accent = habit.color || HABIT_CATEGORY_BY_ID[habit.category]?.color || theme.colors.accent;
  const target = Math.max(1, habit.targetPerPeriod);
  const today = todayISO();
  const born = habitStart(habit);
  const [page, setPage] = useState(0);

  const columns = useMemo(() => {
    const startMonday = weekStartISO(addDays(today, -7 * (weeks - 1) - page * 7 * weeks));
    return Array.from({ length: weeks }, (_, w) => {
      const weekStart = addDays(startMonday, w * 7);
      return Array.from({ length: 7 }, (_, d) => addDays(weekStart, d));
    });
  }, [today, weeks, page]);

  const first = columns[0]![0]!;
  const last = columns[columns.length - 1]![6]!;
  const hasEarlier = first > born;
  const kinds = new Set(columns.flat().map((d) => cellKind(habit, d, today)));
  const quit = isQuitHabit(habit);

  const cellStyle = (kind: CellKind, date: ISODateString) => {
    const isToday = date === today;
    switch (kind) {
      case 'logged': {
        const intensity = Math.min(1, completionsOn(habit, date) / target);
        return { backgroundColor: accent, opacity: 0.35 + 0.65 * intensity };
      }
      case 'skipped':
        return { borderWidth: 1.5, borderStyle: 'dashed' as const, borderColor: accent };
      case 'paused':
        // Dotted: neither a decision about the day (dashed) nor a gap (grey).
        return {
          borderWidth: 1.5,
          borderStyle: 'dotted' as const,
          borderColor: theme.colors.textFaint,
        };
      case 'notDue':
        return { borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border };
      case 'over':
        return { backgroundColor: theme.colors.warning };
      case 'within':
        return { borderWidth: 1.5, borderColor: theme.colors.warning };
      case 'blank':
        return {
          backgroundColor: theme.colors.backgroundDim,
          ...(isToday && { borderWidth: 1, borderColor: accent }),
        };
      default:
        return { opacity: 0 };
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.pager}>
        <Pager
          icon="chevron-back"
          label="Earlier weeks"
          disabled={!hasEarlier}
          onPress={() => setPage((p) => p + 1)}
        />
        <Text variant="caption" color="textMuted" style={styles.range}>
          {formatDate(first < born ? born : first)} – {formatDate(last > today ? today : last)}
        </Text>
        <Pager
          icon="chevron-forward"
          label="Later weeks"
          disabled={page === 0}
          onPress={() => setPage((p) => Math.max(0, p - 1))}
        />
      </View>

      <View style={styles.grid}>
        {columns.map((week) => (
          <View key={week[0]} style={styles.column}>
            {week.map((date) => {
              const kind = cellKind(habit, date, today);
              const tappable = !!onDayPress && kind !== 'future' && kind !== 'before';
              const style = [styles.cell, cellStyle(kind, date)];
              return tappable ? (
                <Pressable
                  key={date}
                  onPress={() => onDayPress!(date)}
                  hitSlop={0}
                  accessibilityRole="button"
                  accessibilityLabel={`${formatDate(date)}: ${cellWords(habit, date, kind)}`}
                  style={style}
                />
              ) : (
                <View key={date} style={style} />
              );
            })}
          </View>
        ))}
      </View>

      {quit ? (
        <View style={styles.legend}>
          <View style={[styles.legendCell, { backgroundColor: theme.colors.backgroundDim }]} />
          <Text variant="caption" color="textMuted">
            None recorded
          </Text>
          {kinds.has('within') && (
            <>
              <View
                style={[styles.legendCell, { borderWidth: 1.5, borderColor: theme.colors.warning }]}
              />
              <Text variant="caption" color="textMuted">
                Within allowance
              </Text>
            </>
          )}
          <View style={[styles.legendCell, { backgroundColor: theme.colors.warning }]} />
          <Text variant="caption" color="textMuted">
            {(habit.allowance ?? 0) > 0 ? 'Over' : 'Slip'}
          </Text>
        </View>
      ) : (
        <View style={styles.legend}>
          <Text variant="caption" color="textMuted">
            Less
          </Text>
          {[0.15, 0.4, 0.7, 1].map((o) => (
            <View key={o} style={[styles.legendCell, { backgroundColor: accent, opacity: o }]} />
          ))}
          <Text variant="caption" color="textMuted">
            More
          </Text>
          {kinds.has('skipped') && (
            <>
              <View
                style={[
                  styles.legendCell,
                  { borderWidth: 1.5, borderStyle: 'dashed', borderColor: accent },
                ]}
              />
              <Text variant="caption" color="textMuted">
                Skipped
              </Text>
            </>
          )}
          {kinds.has('paused') && (
            <>
              <View
                style={[
                  styles.legendCell,
                  { borderWidth: 1.5, borderStyle: 'dotted', borderColor: theme.colors.textFaint },
                ]}
              />
              <Text variant="caption" color="textMuted">
                Paused
              </Text>
            </>
          )}
          {kinds.has('notDue') && (
            <>
              <View
                style={[
                  styles.legendCell,
                  { borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border },
                ]}
              />
              <Text variant="caption" color="textMuted">
                Not due
              </Text>
            </>
          )}
        </View>
      )}
      {onDayPress && (
        <Text variant="caption" color="textMuted">
          {quit
            ? 'Tap a day to record a slip, take one off or add a note.'
            : 'Tap a day to log it, skip it, clear it or add a note.'}
        </Text>
      )}
    </View>
  );
}

function Pager({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: 'chevron-back' | 'chevron-forward';
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      aria-disabled={disabled}
      style={[styles.pagerButton, { opacity: disabled ? 0.3 : 1 }]}
    >
      <Ionicons name={icon} size={16} color={theme.colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing['sm+'] },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pagerButton: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  range: { flex: 1, textAlign: 'center' },
  grid: { flexDirection: 'row', gap: spacing.xs, justifyContent: 'space-between' },
  column: { gap: spacing.xs, flex: 1 },
  cell: { width: '100%', aspectRatio: 1, borderRadius: 3, minHeight: 10 },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
    justifyContent: 'flex-end',
  },
  legendCell: { width: 11, height: 11, borderRadius: 3 },
});
