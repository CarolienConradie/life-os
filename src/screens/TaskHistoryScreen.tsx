import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { SKIP_REASON_LABEL } from '@/constants/skipReasons';
import { CATEGORY_BY_ID, recurrenceLabel } from '@/constants/tasks';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import type { ISODateString, TaskLogEntry } from '@/types';
import {
  buildLogByDate,
  formatLongDate,
  monthCompletionStats,
  resolveOccurrence,
  STREAK_WINDOW,
  taskStreak,
  todayISO,
  unresolvedCategoryLabel,
} from '@/utils';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Each status in words, as History says them. "missed" is the roll-forward's
 *  record of an occurrence nobody decided about: it passed, quietly. */
const STATUS_WORD: Record<TaskLogEntry['status'], string> = {
  completed: 'Done',
  skipped: 'Skipped',
  missed: 'Passed',
};

/** "19 October", for a day cell's spoken label. */
function cellLabel(date: ISODateString): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
  });
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface DayEntry {
  date: ISODateString;
  count: number;
  byStatus: { completed: number; skipped: number; missed: number };
}

export function TaskHistoryScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const tasks = useTasksStore((s) => s.tasks);
  const customCats = useSettingsStore((s) => s.customTaskCategories);
  // The week starts where every other calendar in the app starts it.
  const weekStart = useSettingsStore((s) => s.dateTimePrefs.weekStartDay);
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

    // Leading blanks, up to the first day in the chosen week.
    for (let i = 0; i < (firstDay - weekStart + 7) % 7; i++) days.push(null);

    for (let d = 1; d <= daysInMonth; d++) {
      const y = year;
      const m = String(month + 1).padStart(2, '0');
      const day = String(d).padStart(2, '0');
      days.push(`${y}-${m}-${day}`);
    }
    return days;
  }, [year, month, weekStart]);
  const weekdays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => DAYS[(weekStart + i) % 7]!),
    [weekStart],
  );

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
    () => monthCompletionStats(logByDate, year, month, today),
    [logByDate, year, month, today],
  );
  const streak = useMemo(() => taskStreak(tasks, logByDate, today), [tasks, logByDate, today]);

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
      {/* Header. A pushed screen with no back button was a dead end on the
          phone: no tab bar, and a home-screen app has no browser back. */}
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          onPress={() => navigation.goBack()}
          accessibilityLabel="Go back"
        />
        <View style={{ flex: 1 }}>
          <Text variant="title">Task History</Text>
        </View>
      </View>

      {/* Insights summary */}
      <Card padding={16} style={styles.summaryCard}>
        <View
          style={styles.streakBlock}
          accessible
          accessibilityLabel={`${streak.days} day streak${
            streak.asked > 0
              ? `. Something done on ${streak.kept} of the ${streak.asked} days that asked for something, in the last ${STREAK_WINDOW}`
              : ''
          }`}
        >
          <View style={styles.streakTop}>
            <Ionicons
              name="flame"
              size={18}
              color={streak.days > 0 ? theme.colors.warning : theme.colors.textFaint}
            />
            <Text variant="title" style={styles.streakNum}>
              {streak.days}
            </Text>
          </View>
          <Text variant="caption" color="textMuted">
            day streak
          </Text>
          {/* One bad day isn't the whole picture. */}
          {streak.asked > 0 && (
            <Text variant="caption" color="textFaint">
              {streak.kept} of {streak.asked} days · last {STREAK_WINDOW}
            </Text>
          )}
        </View>
        <View style={styles.statsBlock}>
          <StatItem color={theme.colors.success} label="Done" value={monthStats.completed} />
          <StatItem color={theme.colors.accent} label="Skipped" value={monthStats.skipped} />
          <StatItem color={theme.colors.textFaint} label="Passed" value={monthStats.missed} />
        </View>
      </Card>
      <Text variant="caption" color="textFaint" style={styles.streakNote}>
        A day with nothing due, or only skips, doesn’t break the streak.
      </Text>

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
          {weekdays.map((d) => (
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
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={
                  entry
                    ? `${cellLabel(date)}: ${[
                        entry.byStatus.completed && `${entry.byStatus.completed} done`,
                        entry.byStatus.skipped && `${entry.byStatus.skipped} skipped`,
                        entry.byStatus.missed && `${entry.byStatus.missed} passed`,
                      ]
                        .filter(Boolean)
                        .join(', ')}`
                    : `${cellLabel(date)}: nothing logged`
                }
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
                      <View style={[styles.dot, { backgroundColor: theme.colors.textFaint }]} />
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
          {selected === today ? 'Today' : formatLongDate(new Date(`${selected}T00:00:00`))}
        </Text>
        {selectedLogs.length === 0 ? (
          <EmptyState
            icon="calendar-outline"
            title="Nothing logged"
            message="No task completions on this day."
          />
        ) : (
          <Card padding={4}>
            {selectedLogs.map(({ task: series, log }, i) => {
              // The occurrence as it read that day: its own title, if it had one.
              const task = resolveOccurrence(series, log.date);
              const catMeta =
                CATEGORY_BY_ID[task.category] ?? customCats.find((c) => c.id === task.category);
              const categoryLabel = catMeta?.label ?? unresolvedCategoryLabel(task.category);
              const catColor = catMeta?.color ?? theme.colors.textMuted;
              // A repeat says how it repeats; a one-off says nothing ("Once").
              const recurrence =
                task.recurrence === 'none'
                  ? undefined
                  : { label: recurrenceLabel(task.recurrence, task.recurrenceDays) };
              const why = [log.reason && SKIP_REASON_LABEL[log.reason], log.note && `“${log.note}”`]
                .filter(Boolean)
                .join(' · ');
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
                                : theme.colors.textFaint,
                        },
                      ]}
                    />
                    <View style={{ flex: 1 }}>
                      <View style={styles.logTitleRow}>
                        <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>
                          {task.title}
                        </Text>
                        <Text variant="caption" color="textFaint">
                          {STATUS_WORD[log.status]}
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
                      {why ? (
                        <Text variant="caption" color="textMuted" numberOfLines={2}>
                          {why}
                        </Text>
                      ) : null}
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
    gap: spacing.sm,
    paddingTop: spacing.md,
    marginBottom: spacing.lg,
  },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  streakBlock: { alignItems: 'flex-start', gap: spacing['2xs'] },
  streakNote: { marginBottom: spacing.lg, paddingHorizontal: spacing.xs },
  streakTop: { flexDirection: 'row', alignItems: 'center', gap: spacing['xs+'] },
  streakNum: { fontVariant: ['tabular-nums'] },
  // A column beside the streak: in a row the three ran out of the card at 375px.
  statsBlock: { gap: spacing.xs },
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
