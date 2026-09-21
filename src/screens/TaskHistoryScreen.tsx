import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { CATEGORY_BY_ID, RECURRENCE_BY_ID } from '@/constants/tasks';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useTasksStore } from '@/store/tasksStore';
import type { ISODateString } from '@/types';
import { buildLogByDate, completionStreak, monthCompletionStats, todayISO } from '@/utils';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface DayEntry {
  date: ISODateString;
  count: number;
  byStatus: { completed: number; skipped: number; missed: number };
}

export function TaskHistoryScreen() {
  const theme = useTheme();
  const tasks = useTasksStore((s) => s.tasks);
  const today = todayISO();

  // Navigate months
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth());
  const [selected, setSelected] = useState<ISODateString>(today);

  // Recurring tasks contribute their occurrence log; one-time tasks contribute a
  // synthetic "completed" entry on the day they were finished (see buildLogByDate).
  const logByDate = useMemo(() => buildLogByDate(tasks), [tasks]);

  // Calendar days for the current month view
  const calendarDays = useMemo(() => {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const days: (ISODateString | null)[] = [];

    // Leading blanks
    for (let i = 0; i < firstDay; i++) days.push(null);

    for (let d = 1; d <= daysInMonth; d++) {
      const y = year;
      const m = String(month + 1).padStart(2, '0');
      const day = String(d).padStart(2, '0');
      days.push(`${y}-${m}-${day}`);
    }
    return days;
  }, [year, month]);

  // Build summary entries for visible days
  const dayEntries = useMemo(() => {
    const entries = new Map<ISODateString, DayEntry>();
    for (const [date, logs] of logByDate) {
      let completed = 0;
      let skipped = 0;
      let missed = 0;
      for (const { log: l } of logs) {
        if (l.status === 'completed') completed++;
        else if (l.status === 'skipped') skipped++;
        else if (l.status === 'missed') missed++;
      }
      entries.set(date, { date, count: logs.length, byStatus: { completed, skipped, missed } });
    }
    return entries;
  }, [logByDate]);

  const monthStats = useMemo(
    () => monthCompletionStats(logByDate, year, month),
    [logByDate, year, month],
  );
  const streak = useMemo(() => completionStreak(logByDate, today), [logByDate, today]);

  const selectedLogs = logByDate.get(selected) ?? [];

  function prevMonth() {
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);
    } else setMonth((m) => m - 1);
  }

  function nextMonth() {
    if (month === 11) {
      setYear((y) => y + 1);
      setMonth(0);
    } else setMonth((m) => m + 1);
  }

  return (
    <Screen scroll>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text variant="title">Task History</Text>
        </View>
      </View>

      {/* Insights summary */}
      <Card padding={16} style={styles.summaryCard}>
        <View style={styles.streakBlock}>
          <View style={styles.streakTop}>
            <Ionicons
              name="flame"
              size={18}
              color={streak > 0 ? theme.colors.warning : theme.colors.textFaint}
            />
            <Text variant="title" style={styles.streakNum}>
              {streak}
            </Text>
          </View>
          <Text variant="caption" color="textMuted">
            day streak
          </Text>
        </View>
        <View style={styles.statsBlock}>
          <StatItem color={theme.colors.success} label="Done" value={monthStats.completed} />
          <StatItem color={theme.colors.accent} label="Skipped" value={monthStats.skipped} />
          <StatItem color={theme.colors.danger} label="Missed" value={monthStats.missed} />
        </View>
      </Card>

      {/* Month navigation */}
      <View style={styles.monthNav}>
        <IconButton
          icon="chevron-back-outline"
          tone="soft"
          size={18}
          onPress={prevMonth}
          accessibilityLabel="Previous month"
        />
        <Text variant="heading">
          {MONTHS[month]} {year}
        </Text>
        <IconButton
          icon="chevron-forward-outline"
          tone="soft"
          size={18}
          onPress={nextMonth}
          accessibilityLabel="Next month"
        />
      </View>

      {/* Calendar grid */}
      <Card padding={12} style={styles.calendarCard}>
        <View style={styles.weekdayRow}>
          {DAYS.map((d) => (
            <View key={d} style={styles.weekdayCell}>
              <Text variant="caption" color="textFaint" style={{ fontWeight: '600' }}>
                {d}
              </Text>
            </View>
          ))}
        </View>
        <View style={styles.daysGrid}>
          {calendarDays.map((date, i) => {
            if (!date) return <View key={`blank-${i}`} style={styles.dayCell} />;
            const entry = dayEntries.get(date);
            const isToday = date === today;
            const isSelected = date === selected;
            return (
              <Pressable
                key={date}
                onPress={() => setSelected(date)}
                style={[
                  styles.dayCell,
                  isSelected && {
                    backgroundColor: theme.colors.accentDeep + '22',
                    borderRadius: radius.sm,
                  },
                ]}
              >
                <Text
                  variant="caption"
                  style={{
                    color: isToday ? theme.colors.accentDeep : theme.colors.textSecondary,
                    fontWeight: isToday ? '700' : '400',
                  }}
                >
                  {date.split('-')[2]}
                </Text>
                {entry && (
                  <View style={styles.dotRow}>
                    {entry.byStatus.completed > 0 && (
                      <View style={[styles.dot, { backgroundColor: theme.colors.success }]} />
                    )}
                    {entry.byStatus.skipped > 0 && (
                      <View style={[styles.dot, { backgroundColor: theme.colors.accent }]} />
                    )}
                    {entry.byStatus.missed > 0 && (
                      <View style={[styles.dot, { backgroundColor: theme.colors.danger }]} />
                    )}
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      </Card>

      {/* Selected date detail */}
      <View style={styles.detailSection}>
        <Text variant="label" color="textMuted" style={styles.detailTitle}>
          {selected === today ? 'Today' : selected}
        </Text>
        {selectedLogs.length === 0 ? (
          <EmptyState
            icon="calendar-outline"
            title="Nothing logged"
            message="No task completions on this day."
          />
        ) : (
          <Card padding={4}>
            {selectedLogs.map(({ task, log }, i) => {
              const catMeta = CATEGORY_BY_ID[task.category];
              const categoryLabel = catMeta?.label ?? task.category;
              const catColor = catMeta?.color ?? theme.colors.textMuted;
              const recurrence = RECURRENCE_BY_ID[task.recurrence];
              return (
                <View key={`${task.id}-${log.date}`}>
                  {i > 0 && <Divider />}
                  <View style={styles.logRow}>
                    <View
                      style={[
                        styles.statusDot,
                        {
                          backgroundColor:
                            log.status === 'completed'
                              ? theme.colors.success
                              : log.status === 'skipped'
                                ? theme.colors.accent
                                : theme.colors.danger,
                        },
                      ]}
                    />
                    <View style={{ flex: 1 }}>
                      <View style={styles.logTitleRow}>
                        <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>
                          {task.title}
                        </Text>
                        <Text variant="caption" color="textFaint">
                          {log.status}
                        </Text>
                      </View>
                      <View style={styles.logMeta}>
                        <View style={[styles.catDot, { backgroundColor: catColor }]} />
                        <Text variant="caption" color="textMuted">
                          {categoryLabel}
                        </Text>
                        {recurrence && (
                          <>
                            <Text variant="caption" color="textFaint">
                              ·
                            </Text>
                            <Text variant="caption" color="textFaint">
                              {recurrence.label}
                            </Text>
                          </>
                        )}
                      </View>
                    </View>
                  </View>
                </View>
              );
            })}
          </Card>
        )}
      </View>
    </Screen>
  );
}

function StatItem({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <View style={styles.statItem}>
      <View style={[styles.statDot, { backgroundColor: color }]} />
      <Text variant="bodyStrong" style={styles.statValue}>
        {value}
      </Text>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    marginBottom: spacing.lg,
  },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  streakBlock: { alignItems: 'flex-start', gap: spacing['2xs'] },
  streakTop: { flexDirection: 'row', alignItems: 'center', gap: spacing['xs+'] },
  streakNum: { fontVariant: ['tabular-nums'] },
  statsBlock: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  statItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  statDot: { width: 8, height: 8, borderRadius: radius.full },
  statValue: { fontVariant: ['tabular-nums'] },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  calendarCard: { marginBottom: spacing.xl },
  weekdayRow: { flexDirection: 'row', marginBottom: spacing.sm },
  weekdayCell: { flex: 1, alignItems: 'center', paddingVertical: spacing.xs },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: {
    width: '14.28%',
    aspectRatio: 1.1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing['2xs'],
  },
  dotRow: { flexDirection: 'row', gap: spacing['2xs'] },
  dot: { width: 4, height: 4, borderRadius: radius.full },
  detailSection: { gap: spacing.sm, paddingBottom: spacing['2xl'] },
  detailTitle: { marginLeft: spacing.xs },
  logRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingVertical: spacing['sm+'],
    paddingHorizontal: spacing.sm,
  },
  statusDot: { width: 8, height: 8, borderRadius: radius.full },
  logTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  logMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing['2xs'],
  },
  catDot: { width: 6, height: 6, borderRadius: radius.full },
});
