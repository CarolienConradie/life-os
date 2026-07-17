import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { FadeInView } from '@/components/FadeInView';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { SyncIndicator } from '@/components/SyncIndicator';
import { Text } from '@/components/Text';
import { WeeklyReportCard } from '@/components/WeeklyReportCard';
import { spacing } from '@/constants/theme';
import {
  ActiveRoutineCard,
  CycleCard,
  DashboardHero,
  DomainFold,
  type DomainFoldRow,
  EveningReflectionCard,
  GoalsSummary,
  HabitSkipSheet,
  HabitsSummary,
  InlineMoodRow,
  IntentionPill,
  MorningRitualCard,
  NudgeTray,
  type QuickAction,
  QuickActionsCard,
  QuickMedLogSheet,
  type SetupTarget,
  TaskComposer,
  TaskRow,
  UpNextSection,
  WeekStrip,
} from '@/features';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';
import { useDailyOverview } from '@/hooks/useDailyOverview';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/hooks/useTheme';
import { type TimePhase, useUpNextItems } from '@/hooks/useUpNextItems';
import type { AppStackParamList } from '@/navigation/types';
import { useAuthStore } from '@/store/authStore';
import { useGoalsStore } from '@/store/goalsStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMedicationStore } from '@/store/medicationStore';
import { selectTodayMorning, useMorningStore } from '@/store/morningStore';
import { selectTodayReflection, useReflectionStore } from '@/store/reflectionStore';
import { selectActiveRoutineNow, useRoutinesStore } from '@/store/routinesStore';
import { type DashboardSectionId, useSettingsStore } from '@/store/settingsStore';
import { selectTodayMoodCheckIns, useMoodCheckInStore } from '@/store/moodCheckInStore';
import { selectDueOrOverdue, useTasksStore } from '@/store/tasksStore';
import { useUndoStore } from '@/store/undoStore';
import type { Habit, Task as TaskType } from '@/types';
import { formatLongDate, getTimeOfDay, greeting, todayISO } from '@/utils';

type Nav = NativeStackNavigationProp<AppStackParamList>;

function getTimePhase(): TimePhase {
  const slot = getTimeOfDay();
  if (slot === 'morning') return 'morning';
  if (slot === 'evening' || slot === 'night') return 'evening';
  return 'daytime';
}

const MOOD_FACES: Record<number, string> = {
  1: '😞', 2: '🙁', 3: '😐', 4: '🙂', 5: '😄',
};

function moodGlyph(val: number): string {
  const rounded = Math.round(val);
  return MOOD_FACES[rounded] ?? MOOD_FACES[3] ?? '😐';
}

export function DashboardScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const { isDesktop } = useResponsive();
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskType | null>(null);
  const [medSheetOpen, setMedSheetOpen] = useState(false);
  const [skipHabit, setSkipHabit] = useState<Habit | null>(null);

  const profile = useAuthStore((s) => s.profile);
  const overview = useDailyOverview();
  const dueOrOverdue = useTasksStore(selectDueOrOverdue);
  const toggleTask = useTasksStore((s) => s.toggle);
  const removeTask = useTasksStore((s) => s.remove);
  const restoreTask = useTasksStore((s) => s.restore);
  const pushUndo = useUndoStore((s) => s.push);
  const tasksLoaded = useTasksStore((s) => s.loaded);
  const habits = useHabitsStore((s) => s.habits);
  const toggleHabit = useHabitsStore((s) => s.toggleToday);
  const morningDone = useMorningStore(selectTodayMorning);
  const reflectionDone = useReflectionStore(selectTodayReflection);
  const logMedication = useMedicationStore((s) => s.logDose);
  const activeRoutine = useRoutinesStore(selectActiveRoutineNow);
  const todayMoodCheckIns = useMoodCheckInStore(selectTodayMoodCheckIns);
  const activeGoalsCount = useGoalsStore(
    (s) => s.goals.filter((g) => g.status === 'active').length,
  );
  const sectionPrefs = useSettingsStore((s) => s.dashboardSections);
  const enabledModules = useSettingsStore((s) => s.enabledModules);
  const { fire: fireFeedback } = useCompletionFeedback();

  const firstName = profile?.displayName?.split(' ')[0] ?? 'there';
  const phase = getTimePhase();

  const orderedSections = useMemo(
    () => [...sectionPrefs].sort((a, b) => a.order - b.order).filter((s) => s.enabled),
    [sectionPrefs],
  );
  const isEnabled = (id: DashboardSectionId) => orderedSections.some((s) => s.id === id);

  function confirmDeleteTask(task: TaskType) {
    // Optimistic delete with undo toast — no confirm dialog needed since the
    // action is easily reversible for 5 seconds.
    void removeTask(task.id);
    pushUndo(`Deleted "${task.title}"`, () => {
      void restoreTask(task);
    });
  }

  function goToSetup(target: SetupTarget) {
    switch (target) {
      case 'values':
        return navigation.navigate('Values');
      case 'habits':
        return navigation.navigate('Tabs', { screen: 'Habits' });
      case 'tasks':
        return navigation.navigate('Tabs', { screen: 'Tasks' });
      case 'routines':
        return navigation.navigate('Tabs', { screen: 'Routines' });
      case 'morning':
        return navigation.navigate('MorningMindset');
      case 'wellness':
        return navigation.navigate('Wellness');
      case 'goals':
        return navigation.navigate('Goals');
    }
  }

  const habitRatio = overview.habitsTarget ? overview.habitsCompleted / overview.habitsTarget : 0;
  const routineRatio = overview.routinesActive
    ? overview.routinesCompleted / overview.routinesActive
    : 0;
  const taskRatio =
    overview.tasksDue + overview.tasksCompleted > 0
      ? overview.tasksCompleted / (overview.tasksDue + overview.tasksCompleted)
      : overview.tasksCompleted > 0
        ? 1
        : 0;
  const dayProgress = (habitRatio + routineRatio + taskRatio) / 3;

  const showFullMorningCard = isEnabled('morning') && !morningDone;
  const showIntentionBanner = !!morningDone && isEnabled('morning');
  const showEveningProminent = isEnabled('evening') && phase === 'evening' && !reflectionDone;

  const onOpenMorning = useCallback(() => navigation.navigate('MorningMindset'), [navigation]);
  const onOpenMedication = useCallback(() => navigation.navigate('Medication'), [navigation]);
  const onOpenReflection = useCallback(() => navigation.navigate('Reflection'), [navigation]);
  const onOpenReview = useCallback(() => navigation.navigate('WeeklyReview'), [navigation]);
  const onOpenTask = useCallback((task: TaskType) => {
    setEditingTask(task);
    setComposerOpen(true);
  }, []);
  const onCompleteTask = useCallback(
    (task: TaskType) => {
      void toggleTask(task.id);
      fireFeedback('taskComplete');
    },
    [toggleTask, fireFeedback],
  );
  const onOpenHabit = useCallback(
    (habit: Habit) => navigation.navigate('HabitDetail', { habitId: habit.id }),
    [navigation],
  );
  const onCompleteHabit = useCallback(
    (habit: Habit) => {
      void toggleHabit(habit.id);
      fireFeedback('habitLogged');
    },
    [toggleHabit, fireFeedback],
  );
  const onSkipHabitCb = useCallback((habit: Habit) => setSkipHabit(habit), []);
  const onCompleteMedication = useCallback(
    (medicationId: string, time: string) => {
      void logMedication(medicationId, time, 'taken');
      fireFeedback('taskComplete');
    },
    [logMedication, fireFeedback],
  );

  const upNextItems = useUpNextItems({
    phase,
    theme,
    onOpenMorning,
    onOpenMedication,
    onOpenReflection,
    onOpenTask,
    onCompleteTask,
    onOpenHabit,
    onCompleteHabit,
    onSkipHabit: onSkipHabitCb,
    onCompleteMedication,
    onOpenReview,
  });

  const domainRows: DomainFoldRow[] = useMemo(() => {
    const rows: DomainFoldRow[] = [];
    if (activeRoutine) {
      const total = activeRoutine.steps.length;
      const done = activeRoutine.completedStepIds.length;
      rows.push({
        id: 'right-now',
        icon: 'time-outline',
        name: `Right now — ${activeRoutine.name}`,
        status: `${done}/${total}`,
        onPress: () => navigation.navigate('RoutinePlayer', { routineId: activeRoutine.id }),
      });
    }
    if (enabledModules.includes('goals')) {
      rows.push({
        id: 'goals',
        icon: 'flag-outline',
        name: 'Goals',
        status: activeGoalsCount === 1 ? '1 active' : `${activeGoalsCount} active`,
        onPress: () => navigation.navigate('Goals'),
      });
    }
    if (enabledModules.includes('cycle')) {
      rows.push({
        id: 'cycle',
        icon: 'water-outline',
        name: 'Cycle',
        onPress: () => navigation.navigate('Cycle'),
      });
    }
    return rows;
  }, [activeRoutine, activeGoalsCount, enabledModules, navigation]);

  const quickActions: QuickAction[] = [
    {
      id: 'mood',
      icon: 'happy-outline',
      label: 'Log feeling',
      tone: theme.colors.accent,
      onPress: () => navigation.navigate('QuickMood'),
    },
    {
      id: 'task',
      icon: 'add-circle-outline',
      label: 'Add task',
      tone: theme.colors.info,
      onPress: () => setComposerOpen(true),
    },
    {
      id: 'wellness',
      icon: 'heart-circle-outline',
      label: 'Wellness',
      tone: theme.colors.danger,
      onPress: () => navigation.navigate('Wellness'),
    },
    ...(enabledModules.includes('medication')
      ? [
          {
            id: 'med',
            icon: 'medical-outline' as const,
            label: 'Log meds',
            tone: theme.colors.info,
            onPress: () => setMedSheetOpen(true),
          },
        ]
      : []),
    ...(enabledModules.includes('cycle')
      ? [
          {
            id: 'period',
            icon: 'water-outline' as const,
            label: 'Log period',
            tone: theme.colors.warning,
            onPress: () => navigation.navigate('Cycle'),
          },
        ]
      : []),
    {
      id: 'note',
      icon: 'journal-outline',
      label: 'Reflect',
      tone: theme.colors.warning,
      onPress: () => navigation.navigate('Reflection'),
    },
  ];

  // Render registry — each enabled section is rendered in order
  const sectionRenderers: Record<DashboardSectionId, () => React.ReactNode> = {
    suggestions: () => (
      <View key="suggestions" style={styles.trayWrap}>
        <NudgeTray
          onOpenReview={() => navigation.navigate('WeeklyReview')}
          onRevisitValues={() => navigation.navigate('Values')}
          onNavigateSetup={goToSetup}
        />
      </View>
    ),

    hero: () => (
      <View key="hero">
        <DashboardHero
          loaded={tasksLoaded}
          dayProgress={dayProgress}
          tasksCompleted={overview.tasksCompleted}
          tasksDue={overview.tasksDue}
          habitsCompleted={overview.habitsCompleted}
          habitsTarget={overview.habitsTarget}
          routinesCompleted={overview.routinesCompleted}
          routinesActive={overview.routinesActive}
          onPressTasks={() => navigation.navigate('Tabs', { screen: 'Tasks' })}
          onPressHabits={() => navigation.navigate('Tabs', { screen: 'Habits' })}
          onPressRoutines={() => navigation.navigate('Tabs', { screen: 'Routines' })}
        />
      </View>
    ),

    morning: () => {
      if (!showFullMorningCard) return null;
      const checkinEnabled = isEnabled('checkin');
      return (
        <View key="morning" style={isDesktop && checkinEnabled ? styles.grid2 : undefined}>
          <FadeInView
            delay={40}
            style={isDesktop && checkinEnabled ? [styles.section, styles.gridItem] : styles.section}
          >
            <MorningRitualCard onOpen={() => navigation.navigate('MorningMindset')} />
          </FadeInView>
          {isDesktop && checkinEnabled && (
            <FadeInView delay={60} style={[styles.section, styles.gridItem]}>
              <SectionHeader title="Quick actions" />
              <QuickActionsCard actions={quickActions} />
            </FadeInView>
          )}
        </View>
      );
    },

    checkin: () => {
      // Renamed conceptually to "Quick actions" — a compact grid of common logs.
      const renderedAlongsideMorning = isDesktop && showFullMorningCard && isEnabled('morning');
      if (renderedAlongsideMorning) return null;
      return (
        <FadeInView key="checkin" delay={40} style={styles.section}>
          <SectionHeader title="Quick actions" />
          <QuickActionsCard actions={quickActions} />
        </FadeInView>
      );
    },

    evening: () => (
      <FadeInView key="evening" delay={80} style={styles.section}>
        <EveningReflectionCard onOpen={() => navigation.navigate('Reflection')} />
      </FadeInView>
    ),

    routine: () => {
      // Hide routine section entirely when no matching routine for the current time.
      if (!activeRoutine) return null;
      const tasksEnabled = isEnabled('tasks');
      const block = (
        <FadeInView
          delay={100}
          style={isDesktop && tasksEnabled ? [styles.section, styles.gridItem] : styles.section}
        >
          <SectionHeader
            title="Right now"
            actionLabel="All routines"
            onAction={() => navigation.navigate('Tabs', { screen: 'Routines' })}
          />
          <ActiveRoutineCard
            onOpen={(routineId) => navigation.navigate('RoutinePlayer', { routineId })}
            onBuild={() => navigation.navigate('RoutineBuilder')}
          />
        </FadeInView>
      );
      if (!isDesktop || !tasksEnabled) return <View key="routine">{block}</View>;
      return (
        <View key="routine" style={styles.grid2}>
          {block}
          <View style={[styles.section, styles.gridItem]}>{renderTasksBlock()}</View>
        </View>
      );
    },

    tasks: () => {
      // If routine + tasks both enabled and desktop AND there's an active routine,
      // tasks are already rendered alongside routine.
      const renderedAlongsideRoutine = isDesktop && isEnabled('routine') && !!activeRoutine;
      if (renderedAlongsideRoutine) return null;
      return (
        <View key="tasks" style={styles.section}>
          {renderTasksBlock()}
        </View>
      );
    },

    cycle: () => (
      <FadeInView key="cycle" delay={120} style={styles.section}>
        <CycleCard onOpen={() => navigation.navigate('Cycle')} />
      </FadeInView>
    ),

    habits: () => {
      const goalsEnabled = isEnabled('goals');
      const block = (
        <View
          style={isDesktop && goalsEnabled ? [styles.section, styles.gridItem] : styles.section}
        >
          <SectionHeader
            title="Habit rhythm"
            caption={
              overview.habitsTarget > 0
                ? `${overview.habitsCompleted} of ${overview.habitsTarget} done`
                : 'No habits yet'
            }
            actionLabel="View all"
            onAction={() => navigation.navigate('Tabs', { screen: 'Habits' })}
          />
          <HabitsSummary
            onPressHabit={(id) => navigation.navigate('HabitDetail', { habitId: id })}
            onSkipHabit={(id) => {
              const h = habits.find((x) => x.id === id);
              if (h) setSkipHabit(h);
            }}
          />
        </View>
      );
      if (!isDesktop || !goalsEnabled) return <View key="habits">{block}</View>;
      return (
        <View key="habits" style={styles.grid2}>
          {block}
          <View style={[styles.section, styles.gridItem]}>{renderGoalsBlock()}</View>
        </View>
      );
    },

    goals: () => {
      const renderedAlongsideHabits = isDesktop && isEnabled('habits');
      if (renderedAlongsideHabits) return null;
      return (
        <View key="goals" style={styles.section}>
          {renderGoalsBlock()}
        </View>
      );
    },
  };

  function renderTasksBlock() {
    return (
      <>
        <SectionHeader
          title="Today's tasks"
          caption={dueOrOverdue.length > 0 ? `${dueOrOverdue.length} left` : undefined}
          actionLabel="Add"
          onAction={() => setComposerOpen(true)}
        />
        <Card padding={4} style={styles.listCard}>
          {dueOrOverdue.length === 0 ? (
            <View style={styles.emptyInline}>
              <Ionicons name="sunny-outline" size={18} color={theme.colors.textMuted} />
              <Text variant="body" color="textMuted">
                Nothing due — a clear, open day.
              </Text>
            </View>
          ) : (
            <ScrollView
              style={dueOrOverdue.length > 4 ? styles.tasksScroll : undefined}
              showsVerticalScrollIndicator={dueOrOverdue.length > 4}
              nestedScrollEnabled
            >
              {dueOrOverdue.map((task, i) => (
                <View key={task.id}>
                  {i > 0 && <Divider />}
                  <TaskRow
                    task={task}
                    onToggle={() => {
                      toggleTask(task.id);
                      fireFeedback('taskComplete');
                    }}
                    onPress={() => {
                      setEditingTask(task);
                      setComposerOpen(true);
                    }}
                    onEdit={() => {
                      setEditingTask(task);
                      setComposerOpen(true);
                    }}
                    onDelete={() => confirmDeleteTask(task)}
                  />
                </View>
              ))}
            </ScrollView>
          )}
        </Card>
      </>
    );
  }

  function renderGoalsBlock() {
    return (
      <>
        <SectionHeader
          title="Goals"
          caption="The bigger picture"
          actionLabel="View all"
          onAction={() => navigation.navigate('Goals')}
        />
        <GoalsSummary
          onOpenGoal={(id) => navigation.navigate('GoalDetail', { goalId: id })}
          onAdd={() => navigation.navigate('Goals')}
        />
      </>
    );
  }

  return (
    <Screen scroll>
      {/* Interactive header — greeting + avatar. Tapping the greeting opens
          today's Daily Overview. */}
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.navigate('DailyOverview', { date: todayISO() })}
          style={styles.greeting}
        >
          <Text variant="caption" color="textMuted">
            {formatLongDate()}
          </Text>
          <Text variant="title">
            {greeting()}, {firstName}.
          </Text>
        </Pressable>
        <View style={styles.headerActions}>
          <SyncIndicator />
          <Pressable
            onPress={() => navigation.navigate('Profile')}
            accessibilityLabel="Open profile"
          >
            <Avatar name={profile?.displayName ?? 'You'} />
          </Pressable>
        </View>
      </View>

      {/* Horizontal scroll of mini summary cards — each card is tappable
          and shows a quick stat. Replaces the old static greeting area. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.summaryScroll}
        contentContainerStyle={styles.summaryScrollContent}
      >
        {todayMoodCheckIns.length > 0 ? (
          <SummaryCard
            icon="happy-outline"
            label="Mood"
            value={moodGlyph(todayMoodCheckIns[0]?.mood ?? 3)}
            color={theme.colors.accent}
            onPress={() => navigation.navigate('QuickMood')}
          />
        ) : (
          <SummaryCard
            icon="happy-outline"
            label="Log mood"
            value={'Tap'}
            color={theme.colors.accent}
            onPress={() => navigation.navigate('QuickMood')}
          />
        )}
        <SummaryCard
          icon="checkmark-circle-outline"
          label="Tasks"
          value={`${overview.tasksCompleted}/${overview.tasksDue + overview.tasksCompleted}`}
          color={theme.colors.info}
          onPress={() => navigation.navigate('Tabs', { screen: 'Tasks' })}
        />
        <SummaryCard
          icon="repeat-outline"
          label="Habits"
          value={`${overview.habitsCompleted}/${overview.habitsTarget}`}
          color={theme.colors.accent}
          onPress={() => navigation.navigate('Tabs', { screen: 'Habits' })}
        />
        {activeRoutine && (
          <SummaryCard
            icon="time-outline"
            label="Routine"
            value={`${activeRoutine.completedStepIds.length}/${activeRoutine.steps.length}`}
            color={theme.colors.warning}
            onPress={() => navigation.navigate('RoutinePlayer', { routineId: activeRoutine.id })}
          />
        )}
        {morningDone && (
          <SummaryCard
            icon="compass-outline"
            label="Intention"
            value={'Set'}
            color={theme.colors.accentDeep}
            onPress={() => navigation.navigate('MorningMindset')}
          />
        )}
      </ScrollView>

      {/* Intention pill — always visible eye-level reminder when set. */}
      {morningDone && (
        <View style={styles.bannerWrap}>
          <IntentionPill onPress={() => navigation.navigate('MorningMindset')} />
        </View>
      )}

      {/* 7-day strip — tappable days open the Daily Overview. */}
      <WeekStrip onSelect={(d) => navigation.navigate('DailyOverview', { date: d })} />

      {/* Inline mood — one-tap check-in, collapses to a subtle chip once done. */}
      <InlineMoodRow onOpenFull={() => navigation.navigate('QuickMood')} />

      {/* Up Next — the primary object of the redesigned Today. */}
      <UpNextSection items={upNextItems} />

      {/* Weekly summary — compact stats card showing this week's progress. */}
      <View style={styles.section}>
        <WeeklyReportCard onOpenReport={() => navigation.navigate('WeeklyReview')} />
      </View>

      {/* Render enabled sections in user-defined order */}
      {orderedSections.map((s) => {
        // Skip evening here if it's already rendered prominently above
        if (s.id === 'evening' && showEveningProminent) return null;
        return sectionRenderers[s.id]?.();
      })}

      {/* Collapsed domain summaries — one-line at-a-glance rows for domains
          that don't need to live open on the Dashboard. */}
      <View style={styles.section}>
        <DomainFold rows={domainRows} />
      </View>

      <TaskComposer
        visible={composerOpen}
        task={editingTask}
        onClose={() => {
          setComposerOpen(false);
          setEditingTask(null);
        }}
        defaultDueToday={!editingTask}
      />

      <QuickMedLogSheet visible={medSheetOpen} onClose={() => setMedSheetOpen(false)} />

      <HabitSkipSheet habit={skipHabit} date={todayISO()} onClose={() => setSkipHabit(null)} />
    </Screen>
  );
}

function SummaryCard({
  icon, label, value, color, onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  color: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      style={({ pressed }) => [
        styles.summaryPill,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
        },
        pressed && { opacity: 0.7 },
      ]}
    >
      <View style={[styles.summaryIcon, { backgroundColor: color + '18' }]}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <Text variant="caption" color="textFaint" style={{ fontSize: 10, letterSpacing: 0.5 }}>
        {label}
      </Text>
      <Text variant="bodyStrong" style={{ fontSize: 15 }}>
        {value}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    marginBottom: spacing.md,
  },
  greeting: { gap: spacing.xs, flex: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  summaryScroll: { marginBottom: spacing.md, marginLeft: -20 },
  summaryScrollContent: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
  },
  summaryPill: {
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    minWidth: 76,
  },
  summaryIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trayWrap: { marginBottom: spacing.md },
  bannerWrap: { marginBottom: spacing.sm },
  section: { marginTop: spacing.xl, marginBottom: spacing.md, gap: spacing.md },
  grid2: { flexDirection: 'row', gap: spacing.lg },
  gridItem: { flex: 1 },
  listCard: { paddingHorizontal: spacing.md },
  tasksScroll: { maxHeight: 360 },
  emptyInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 18,
    paddingHorizontal: spacing.sm,
  },
});
