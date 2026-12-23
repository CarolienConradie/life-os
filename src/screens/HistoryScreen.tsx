import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { Divider } from '@/components/Divider';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { SegmentedControl } from '@/components/SegmentedControl';
import { SkeletonList } from '@/components/Skeleton';
import { Text } from '@/components/Text';
import { describeMood, faceFor } from '@/constants/mood';
import { radius, spacing } from '@/constants/theme';
import { HabitHistoryTable, RitualHistoryCard } from '@/features';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { exportHistoryCSV } from '@/services/historyExport';
import { useDailyStateStore } from '@/store/dailyStateStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRitualSkipStore } from '@/store/ritualSkipStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import type { ISODateString, MoodCheckIn, MorningEntry, Reflection, TaskLogEntry } from '@/types';
import {
  addDays,
  buildLogByDate,
  daysBetween,
  formatClock,
  formatDate,
  routineLogByDate,
  shortWeekday,
  todayISO,
} from '@/utils';

type WindowKey = '7' | '14' | '30' | 'all';
type HistoryFilter = 'all' | 'mood' | 'morning' | 'evening' | 'habits' | 'tasks' | 'routine';

/** How many days back each window covers. `all` is unbounded. */
const WINDOW_DAYS: Record<WindowKey, number | null> = {
  '7': 7,
  '14': 14,
  '30': 30,
  all: null,
};

const FILTERS: { value: HistoryFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'mood', label: 'Mood' },
  { value: 'morning', label: 'Morning' },
  { value: 'evening', label: 'Evening' },
  { value: 'habits', label: 'Habits' },
  { value: 'tasks', label: 'Tasks' },
  { value: 'routine', label: 'Routine' },
];

const TASK_STATUS: Record<
  TaskLogEntry['status'],
  { icon: keyof typeof Ionicons.glyphMap; label: string }
> = {
  completed: { icon: 'checkmark-circle', label: 'Done' },
  skipped: { icon: 'pause-circle', label: 'Skipped' },
  // Written by the roll-forward for an occurrence nobody decided about: an
  // absence, as an untouched habit day is, not a verdict in red.
  missed: { icon: 'ellipse-outline', label: 'Passed' },
};

interface DaySection {
  date: ISODateString;
  moods: MoodCheckIn[];
  morning: MorningEntry | null;
  reflection: Reflection | null;
  /** Names of routines the user skipped on this day. */
  skippedRoutines: string[];
  /** "Morning flow → Ten-minute reset" per replaced routine, one line each. */
  replacedRoutines: string[];
  /** Names of routines fully handled on this day. */
  completedRoutines: string[];
  /** Names of habits completed on this day ("Habit ×3" for multi-count days). */
  completedHabits: string[];
  /** Habit skips: "Habit, excused" / "Habit, missed". */
  habitSkips: string[];
  /** Notes written about the day: "Habit: the note". */
  habitNotes: string[];
  /** Task titles with their completion status, from the task log. */
  taskEntries: { title: string; status: TaskLogEntry['status'] }[];
}

/** A day-by-day digest of everything the user recorded about themselves: mood
 *  check-ins, the morning's gratitude, and the evening reflection.
 *  An analytics header (mood line chart) summarises a 7/14/30-day/All
 *  window, and the chips filter the arc below by artifact type. */
export function HistoryScreen() {
  const theme = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const checkIns = useMoodCheckInStore((s) => s.checkIns);
  const ritualSkips = useRitualSkipStore((s) => s.skips);
  const unskipRitual = useRitualSkipStore((s) => s.unskip);
  const mornings = useMorningStore((s) => s.entries);
  const reflections = useReflectionStore((s) => s.reflections);
  // The coverage strip counts **check-ins**, which is what the app asks for and
  // what the research needs. Gratitude and the written reflection are optional
  // practices now: a day with the numbers recorded and nothing written is a
  // complete day, and the strip has to agree with that or it becomes the
  // scoreboard this screen is explicitly not.
  const stateEntries = useDailyStateStore((s) => s.entries);
  const morningCheckIns = useMemo(
    () => stateEntries.filter((e) => e.slot === 'morning').map((e) => ({ date: e.eventDate })),
    [stateEntries],
  );
  const eveningCheckIns = useMemo(
    () => stateEntries.filter((e) => e.slot === 'evening').map((e) => ({ date: e.eventDate })),
    [stateEntries],
  );
  const habits = useHabitsStore((s) => s.habits);
  const tasks = useTasksStore((s) => s.tasks);
  const routines = useRoutinesStore((s) => s.routines);
  // History is a join over several stores; it is only trustworthy once the two
  // that carry most of its rows have loaded. Showing "Nothing here yet" before
  // then tells the user their history is empty when it simply hasn't arrived.
  // Both hooks must run unconditionally: `&&` between two hook calls
  // short-circuits the second one out of the render.
  const tasksLoaded = useTasksStore((st) => st.loaded);
  const habitsLoaded = useHabitsStore((st) => st.loaded);
  const historyLoaded = tasksLoaded && habitsLoaded;

  const [window, setWindow] = useState<WindowKey>('all');
  const [filter, setFilter] = useState<HistoryFilter>('all');

  async function onExport() {
    const ok = await exportHistoryCSV({
      checkIns,
      mornings,
      reflections,
      habits,
      tasks,
      routines,
    });
    if (!ok) {
      Alert.alert('Nothing to export', 'There is no history data to export yet.');
    }
  }

  const today = todayISO();
  const windowDays = WINDOW_DAYS[window];
  const cutoff = windowDays === null ? null : addDays(today, -(windowDays - 1));

  const taskLogByDate = useMemo(() => buildLogByDate(tasks), [tasks]);
  // Archived habits keep their past: one set down last week still has last
  // week's days, and dropping it made them vanish from every screen at once.
  const historyHabits = useMemo(() => {
    const since = addDays(today, -13);
    return habits.filter(
      (h) =>
        h.kind !== 'quit' &&
        (!h.archived ||
          h.completedDates.some((d) => d >= since) ||
          (h.skips ?? []).some((s) => s.date >= since)),
    );
  }, [habits, today]);

  const sections = useMemo(() => {
    const byDate = new Map<ISODateString, DaySection>();
    const upsert = (date: ISODateString): DaySection => {
      let s = byDate.get(date);
      if (!s) {
        s = {
          date,
          moods: [],
          morning: null,
          reflection: null,
          skippedRoutines: [],
          replacedRoutines: [],
          completedRoutines: [],
          completedHabits: [],
          habitSkips: [],
          habitNotes: [],
          taskEntries: [],
        };
        byDate.set(date, s);
      }
      return s;
    };
    // Group by the stored local `date`, not the UTC timestamp, so check-ins
    // land on the day the user actually logged them.
    for (const c of checkIns) upsert(c.date).moods.push(c);
    for (const m of mornings) {
      const s = upsert(m.date);
      s.morning = s.morning ?? m;
    }
    for (const r of reflections) {
      const s = upsert(r.date);
      s.reflection = s.reflection ?? r;
    }
    // Habit completions are a multiset of dates (one per logged completion), so
    // count per day and label multi-count days ("Habit ×3").
    for (const habit of habits) {
      const byDate = new Map<ISODateString, number>();
      for (const d of habit.completedDates) byDate.set(d, (byDate.get(d) ?? 0) + 1);
      for (const [date, n] of byDate) {
        upsert(date).completedHabits.push(n > 1 ? `${habit.name} ×${n}` : habit.name);
      }
      for (const skip of habit.skips ?? []) {
        upsert(skip.date).habitSkips.push(
          `${habit.name} (${skip.keepStreak ? 'excused' : 'missed'})`,
        );
      }
      for (const [date, text] of Object.entries(habit.notes ?? {})) {
        upsert(date).habitNotes.push(`${habit.name}: ${text}`);
      }
    }
    // Task history: one entry per logged occurrence (recurring) plus a synthetic
    // "completed" entry for one-time tasks on the day they were finished.
    for (const [date, entries] of taskLogByDate) {
      const s = upsert(date);
      for (const { task, log } of entries) {
        s.taskEntries.push({ title: task.title, status: log.status });
      }
    }
    // Routine outcomes accumulate per routine across days (skippedDates /
    // completedDates / swapLog), so each one is filed under the day it happened.
    for (const [date, log] of routineLogByDate(routines)) {
      const s = upsert(date);
      s.completedRoutines.push(...log.completed);
      s.skippedRoutines.push(...log.skipped);
      s.replacedRoutines.push(...log.replaced);
    }
    // Newest day first.
    return [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [checkIns, mornings, reflections, habits, taskLogByDate, routines]);

  const visibleSections = useMemo(() => {
    if (!cutoff) return sections;
    return sections.filter((s) => s.date >= cutoff);
  }, [sections, cutoff]);

  const hasBlock = (s: DaySection): boolean => {
    switch (filter) {
      case 'mood':
        return s.moods.length > 0;
      case 'morning':
        return s.morning != null;
      case 'evening':
        return s.reflection != null;
      case 'habits':
        return s.completedHabits.length > 0 || s.habitSkips.length > 0 || s.habitNotes.length > 0;
      case 'tasks':
        return s.taskEntries.length > 0;
      case 'routine':
        return (
          s.completedRoutines.length > 0 ||
          s.skippedRoutines.length > 0 ||
          s.replacedRoutines.length > 0 ||
          s.replacedRoutines.length > 0
        );
      default:
        return (
          s.moods.length > 0 ||
          s.morning != null ||
          s.reflection != null ||
          s.skippedRoutines.length > 0 ||
          s.completedRoutines.length > 0 ||
          s.completedHabits.length > 0 ||
          s.habitSkips.length > 0 ||
          s.habitNotes.length > 0 ||
          s.taskEntries.length > 0
        );
    }
  };

  const filteredSections = visibleSections.filter(hasBlock);
  const total = sections.length;

  if (!historyLoaded) {
    return (
      <Screen scroll>
        <View style={styles.header}>
          <IconButton
            icon="chevron-back"
            onPress={() => navigation.goBack()}
            accessibilityLabel="Go back"
          />
          <Text variant="title" heading={1} style={styles.headerTitle}>
            History
          </Text>
        </View>
        <SkeletonList count={4} />
      </Screen>
    );
  }

  if (total === 0) {
    return (
      <Screen scroll>
        <View style={styles.header}>
          <IconButton
            icon="chevron-back"
            onPress={() => navigation.goBack()}
            accessibilityLabel="Go back"
          />
          <Text variant="title" heading={1} style={styles.headerTitle}>
            History
          </Text>
          <IconButton
            icon="download-outline"
            tone="soft"
            accessibilityLabel="Export history as CSV"
            onPress={onExport}
          />
        </View>
        <EmptyState
          icon="time-outline"
          title="Nothing here yet"
          message="Mood check-ins, completed habits and tasks, your morning gratitude, the evening reflection and routines will appear here, day by day."
        />
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        {/* History moved off the tab bar to the stack, so it now needs its own
            way back: a tab never did. */}
        <IconButton
          icon="chevron-back"
          onPress={() => navigation.goBack()}
          accessibilityLabel="Go back"
        />
        <View style={{ flex: 1 }}>
          <Text variant="title" heading={1}>
            History
          </Text>
          <Text variant="caption" color="textMuted">
            Mood · habits · tasks · routines · reflection
          </Text>
        </View>
        <IconButton
          icon="download-outline"
          tone="soft"
          accessibilityLabel="Export history as CSV"
          onPress={onExport}
        />
      </View>

      <View style={styles.historyCard}>
        <RitualHistoryCard
          morningCheckIns={morningCheckIns}
          checkIns={checkIns}
          eveningCheckIns={eveningCheckIns}
          skips={ritualSkips}
          today={today}
          onOpen={(ritual, date) => {
            // A skipped day that is still inside the catch-up window is openable:
            // clear the skip first so the day stops reading as declined.
            unskipRitual(ritual, date);
            // The quick check-in is only ever openable for today, so it needs no
            // date: it records the moment it is answered in.
            if (ritual === 'midday') navigation.navigate('QuickMood');
            // The strip tracks *check-ins*, so filling in a gap means the
            // check-in for that day, not the gratitude or the reflection,
            // which are optional practices and were never what this cell was
            // counting.
            else navigation.navigate('StateCheckIn', { slot: ritual, date });
          }}
        />
      </View>

      <View style={styles.control}>
        <SegmentedControl<WindowKey>
          value={window}
          onChange={setWindow}
          segments={[
            { value: '7', label: '7 days' },
            { value: '14', label: '14 days' },
            { value: '30', label: '30 days' },
            { value: 'all', label: 'All' },
          ]}
        />
      </View>

      <View style={styles.chipRow}>
        {FILTERS.map((f) => (
          <Chip
            key={f.value}
            label={f.label}
            selected={filter === f.value}
            onPress={() => setFilter(f.value)}
          />
        ))}
      </View>

      {(filter === 'all' || filter === 'habits') && historyHabits.length > 0 && (
        <View style={styles.habitTable}>
          <HabitHistoryTable habits={historyHabits} today={today} />
        </View>
      )}

      {filteredSections.length === 0 ? (
        <Text variant="caption" color="textMuted" style={styles.noneInWindow}>
          No entries in this window.
        </Text>
      ) : (
        filteredSections.map((section) => {
          const showMorning = (filter === 'all' || filter === 'morning') && section.morning != null;
          const showMoods = (filter === 'all' || filter === 'mood') && section.moods.length > 0;
          const showReflection =
            (filter === 'all' || filter === 'evening') && section.reflection != null;
          const showCompletedHabits =
            (filter === 'all' || filter === 'habits') && section.completedHabits.length > 0;
          const showHabitSkips =
            (filter === 'all' || filter === 'habits') && section.habitSkips.length > 0;
          const showHabitNotes =
            (filter === 'all' || filter === 'habits') && section.habitNotes.length > 0;
          const showTasks =
            (filter === 'all' || filter === 'tasks') && section.taskEntries.length > 0;
          const showCompletedRoutines =
            (filter === 'all' || filter === 'routine') && section.completedRoutines.length > 0;
          const showSkippedRoutines =
            (filter === 'all' || filter === 'routine') && section.skippedRoutines.length > 0;
          const showReplacedRoutines =
            (filter === 'all' || filter === 'routine') && section.replacedRoutines.length > 0;

          if (
            !showMorning &&
            !showMoods &&
            !showReflection &&
            !showCompletedHabits &&
            !showHabitSkips &&
            !showTasks &&
            !showCompletedRoutines &&
            !showSkippedRoutines
          )
            return null;
          const label =
            section.date === today ? 'Today' : `${historyDayLabel(section.date)} · ${section.date}`;
          return (
            <View key={section.date} style={styles.section}>
              <Text variant="label" color="textMuted" style={styles.dateLabel}>
                {label}
              </Text>

              {showMorning && section.morning && (
                <Card padding={16} style={styles.card}>
                  <CardRow
                    icon="partly-sunny"
                    tone={theme.colors.accentDeep}
                    title="Morning mindset"
                    detail={
                      section.morning.gratitudeList.filter(Boolean).length > 0
                        ? `Grateful for ${section.morning.gratitudeList.filter(Boolean).join(', ')}`
                        : section.morning.dailyIntention || 'Morning ritual'
                    }
                  />
                  {section.morning.dailyIntention ? (
                    <Text variant="body" color="textSecondary" style={styles.intention}>
                      {section.morning.dailyIntention}
                    </Text>
                  ) : null}
                </Card>
              )}

              {showMoods && section.moods.length > 0 && (
                <Card padding={4}>
                  {section.moods.map((m, i) => (
                    <View key={m.id}>
                      {i > 0 && <Divider />}
                      <View style={styles.moodRow}>
                        <Text style={styles.faceGlyph}>{faceFor(m.mood).glyph}</Text>
                        <View style={{ flex: 1 }}>
                          <Text variant="bodyStrong">Feeling {describeMood(m)}</Text>
                          {m.note ? (
                            <Text variant="caption" color="textMuted" numberOfLines={2}>
                              {m.note}
                            </Text>
                          ) : null}
                        </View>
                        <Text variant="caption" color="textMuted">
                          {formatClock(m.timestamp.slice(11, 16))}
                        </Text>
                      </View>
                    </View>
                  ))}
                </Card>
              )}

              {showReflection && section.reflection && (
                <Card padding={16} style={styles.card}>
                  <CardRow
                    icon="moon-outline"
                    tone={theme.colors.info}
                    title="Evening reflection"
                    detail={
                      section.reflection.wentWell ||
                      section.reflection.challenged ||
                      section.reflection.learned ||
                      section.reflection.note ||
                      'Reflection logged'
                    }
                  />
                </Card>
              )}

              {showCompletedHabits && (
                <Card padding={16} style={styles.card}>
                  <CardRow
                    icon="checkmark-circle-outline"
                    tone={theme.colors.success}
                    title="Habits completed"
                    detail={section.completedHabits.join(', ')}
                  />
                </Card>
              )}

              {showHabitSkips && (
                <Card padding={16} style={styles.card}>
                  <CardRow
                    icon="pause-circle-outline"
                    tone={theme.colors.textMuted}
                    title="Habit skipped"
                    detail={section.habitSkips.join(', ')}
                  />
                </Card>
              )}

              {showHabitNotes && (
                <Card padding={16} style={styles.card}>
                  <CardRow
                    icon="document-text-outline"
                    tone={theme.colors.textMuted}
                    title={section.habitNotes.length === 1 ? 'Habit note' : 'Habit notes'}
                    detail={section.habitNotes.join('\n')}
                  />
                </Card>
              )}

              {showTasks && section.taskEntries.length > 0 && (
                <Card padding={4}>
                  {section.taskEntries.map((t, i) => (
                    <View key={`${t.title}-${i}`}>
                      {i > 0 && <Divider />}
                      <View style={styles.taskRow}>
                        <Ionicons
                          name={TASK_STATUS[t.status].icon}
                          size={16}
                          color={taskStatusColor(theme, t.status)}
                        />
                        <Text variant="bodyStrong" numberOfLines={1} style={styles.taskTitle}>
                          {t.title}
                        </Text>
                        <Text variant="caption" color="textMuted">
                          {TASK_STATUS[t.status].label}
                        </Text>
                      </View>
                    </View>
                  ))}
                </Card>
              )}

              {showCompletedRoutines && (
                <Card padding={16} style={styles.card}>
                  <CardRow
                    icon="checkmark-done-outline"
                    tone={theme.colors.success}
                    title="Routine completed"
                    detail={section.completedRoutines.join(', ')}
                  />
                </Card>
              )}

              {showReplacedRoutines && (
                <Card padding={16} style={styles.card}>
                  <CardRow
                    icon="swap-horizontal-outline"
                    tone={theme.colors.textMuted}
                    title="Routine replaced"
                    detail={section.replacedRoutines.join(', ')}
                  />
                </Card>
              )}

              {showSkippedRoutines && (
                <Card padding={16} style={styles.card}>
                  <CardRow
                    icon="pause-circle-outline"
                    tone={theme.colors.textMuted}
                    title="Routine skipped"
                    detail={
                      section.skippedRoutines.length === 1
                        ? section.skippedRoutines[0]!
                        : `${section.skippedRoutines.join(', ')}`
                    }
                  />
                </Card>
              )}
            </View>
          );
        })
      )}
    </Screen>
  );
}

/** Friendly label for a past day, avoiding the "Xd overdue" task phrasing. */
function historyDayLabel(date: ISODateString): string {
  const diff = daysBetween(todayISO(), date);
  if (diff === -1) return 'Yesterday';
  if (diff < 0 && diff > -7) return shortWeekday(date);
  return formatDate(date);
}

function taskStatusColor(theme: ReturnType<typeof useTheme>, status: TaskLogEntry['status']) {
  if (status === 'completed') return theme.colors.success;
  if (status === 'skipped') return theme.colors.accent;
  return theme.colors.textFaint;
}

function CardRow({
  icon,
  tone,
  title,
  detail,
}: {
  icon: string;
  tone: string;
  title: string;
  detail: string;
}) {
  return (
    <View style={styles.cardRow}>
      <View style={[styles.cardIcon, { backgroundColor: tone + '22' }]}>
        <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={14} color={tone} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" color="textMuted" numberOfLines={2}>
          {detail}
        </Text>
      </View>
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
  headerTitle: { flex: 1 },
  historyCard: { marginBottom: spacing.xl },
  habitTable: { marginBottom: spacing.xl },
  control: { marginBottom: spacing.lg },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  noneInWindow: { marginLeft: spacing.xs, paddingVertical: spacing.sm },
  section: { gap: spacing.sm, marginBottom: spacing.xl },
  dateLabel: { marginLeft: spacing.xs },
  card: { gap: spacing['sm+'] },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing['sm+'] },
  cardIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  intention: { marginTop: spacing['2xs'] },
  moodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingVertical: spacing['sm+'],
    paddingHorizontal: spacing.md,
  },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingVertical: spacing['sm+'],
    paddingHorizontal: spacing.md,
  },
  taskTitle: { flex: 1 },
  faceGlyph: { fontSize: 18, lineHeight: 22 },
});
