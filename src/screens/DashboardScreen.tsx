import React, { memo, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { Card } from '@/components/Card';
import { Avatar } from '@/components/Avatar';
import { Divider } from '@/components/Divider';
import { ProgressRing } from '@/components/ProgressRing';
import { SectionHeader } from '@/components/SectionHeader';
import { FadeInView } from '@/components/FadeInView';
import { Skeleton } from '@/components/Skeleton';
import { IconButton } from '@/components/IconButton';
import { UpNextCard, type UpNextItem } from '@/components/UpNextCard';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';
import {
  MorningRitualCard,
  QuickActionsCard,
  type QuickAction,
  EveningReflectionCard,
  IntentionBanner,
  MorningArtifacts,
  TaskRow,
  TaskComposer,
  HabitsSummary,
  HabitSkipSheet,
  ActiveRoutineCard,
  GoalsSummary,
  NudgeTray,
  CycleCard,
  QuickMedLogSheet,
  type SetupTarget,
} from '@/features';
import type { Habit } from '@/types';
import { useTheme } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import { useDailyOverview } from '@/hooks/useDailyOverview';
import { useAuthStore } from '@/store/authStore';
import { useTasksStore, selectDueOrOverdue } from '@/store/tasksStore';
import { useUndoStore } from '@/store/undoStore';
import type { Task as TaskType } from '@/types';
import { useHabitsStore } from '@/store/habitsStore';
import { useRoutinesStore, selectActiveRoutineNow } from '@/store/routinesStore';
import { useMorningStore, selectTodayMorning } from '@/store/morningStore';
import { useReflectionStore, selectTodayReflection } from '@/store/reflectionStore';
import { useMedicationStore, selectTodayPendingDoses } from '@/store/medicationStore';
import { useSettingsStore, type DashboardSectionId } from '@/store/settingsStore';
import { greeting, formatLongDate, getTimeOfDay, todayISO, isPeriodComplete, isHabitDueOn, skipOn } from '@/utils';
import { spacing } from '@/constants/theme';
import type { AppStackParamList } from '@/navigation/types';

type Nav = NativeStackNavigationProp<AppStackParamList>;

type TimePhase = 'morning' | 'daytime' | 'evening';

function getTimePhase(): TimePhase {
  const slot = getTimeOfDay();
  if (slot === 'morning') return 'morning';
  if (slot === 'evening' || slot === 'night') return 'evening';
  return 'daytime';
}

export function DashboardScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const { isDesktop } = useResponsive();
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskType | null>(null);
  const [medSheetOpen, setMedSheetOpen] = useState(false);
  const [skipHabit, setSkipHabit] = useState<Habit | null>(null);
  const [upNextExpanded, setUpNextExpanded] = useState(false);
  const UP_NEXT_COLLAPSED_LIMIT = 4;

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
  const pendingDoses = useMedicationStore(selectTodayPendingDoses);
  const logMedication = useMedicationStore((s) => s.logDose);
  const activeRoutine = useRoutinesStore(selectActiveRoutineNow);
  const sectionPrefs = useSettingsStore((s) => s.dashboardSections);
  const enabledModules = useSettingsStore((s) => s.enabledModules);
  const { fire: fireFeedback } = useCompletionFeedback();

  const firstName = profile?.displayName?.split(' ')[0] ?? 'there';
  const phase = getTimePhase();

  const orderedSections = useMemo(
    () => [...sectionPrefs].sort((a, b) => a.order - b.order).filter((s) => s.enabled),
    [sectionPrefs]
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
  const routineRatio = overview.routinesActive ? overview.routinesCompleted / overview.routinesActive : 0;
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

  const upNextItems = useMemo((): UpNextItem[] => {
    const items: UpNextItem[] = [];
    const today = todayISO();

    if (!morningDone && phase === 'morning') {
      items.push({
        id: 'morning-ritual',
        type: 'morning',
        title: 'Start your morning',
        subtitle: 'Gratitude, affirmations & intention',
        icon: 'partly-sunny-outline',
        color: theme.colors.accent,
        onPress: () => navigation.navigate('MorningMindset'),
      });
    }

    if (enabledModules.includes('medication')) {
      const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();
      const due = pendingDoses.filter((p) => {
        const [h, m] = p.time.split(':').map(Number);
        return (h ?? 0) * 60 + (m ?? 0) <= nowMinutes + 30;
      });
      for (const dose of due) {
        items.push({
          id: `med-${dose.medication.id}-${dose.time}`,
          type: 'medication',
          title: dose.medication.name,
          subtitle: `${dose.time} · ${dose.medication.dosage}`,
          icon: 'medical-outline',
          color: theme.colors.info,
          onPress: () => navigation.navigate('Medication'),
          onComplete: () => {
            logMedication(dose.medication.id, dose.time, 'taken');
            fireFeedback('taskComplete');
          },
        });
      }
    }

    const overdue = dueOrOverdue.filter((t) => !t.completed).sort((a, b) => {
      const prio: Record<string, number> = { high: 0, medium: 1, low: 2, none: 3 };
      return (prio[a.priority] ?? 3) - (prio[b.priority] ?? 3);
    });
    for (const task of overdue) {
      items.push({
        id: `task-${task.id}`,
        type: 'task',
        title: task.title,
        subtitle: task.priority === 'high' ? 'High priority' : undefined,
        icon: 'checkmark-circle-outline',
        color: task.priority === 'high' ? theme.colors.danger : theme.colors.info,
        onPress: () => { setEditingTask(task); setComposerOpen(true); },
        onComplete: () => { toggleTask(task.id); fireFeedback('taskComplete'); },
      });
    }

    // Exclude archived (paused) habits and any habit the user has already
    // logged as skipped for today — they shouldn't nag from Up Next.
    const activeHabits = habits.filter(
      (h) => !h.archived && isHabitDueOn(h, today) && !skipOn(h, today)
    );
    const incompleteHabits = activeHabits
      .filter((h) => !isPeriodComplete(h, today))
      .sort((a, b) => b.completedDates.length - a.completedDates.length);
    for (const habit of incompleteHabits) {
      items.push({
        id: `habit-${habit.id}`,
        type: 'habit',
        title: habit.name,
        subtitle: `${habit.completedDates.filter((d) => d === today).length}/${habit.targetPerPeriod} today`,
        icon: (habit.icon || 'repeat-outline') as keyof typeof Ionicons.glyphMap,
        color: habit.color || theme.colors.accent,
        onPress: () => navigation.navigate('HabitDetail', { habitId: habit.id }),
        onComplete: () => { toggleHabit(habit.id); fireFeedback('habitLogged'); },
        onSkip: () => setSkipHabit(habit),
      });
    }

    if (phase === 'evening' && !reflectionDone) {
      items.push({
        id: 'evening-reflection',
        type: 'evening',
        title: 'Close your day',
        subtitle: 'Reflect on how today went',
        icon: 'moon-outline',
        color: theme.colors.warning,
        onPress: () => navigation.navigate('Reflection'),
      });
    }

    return items;
  }, [morningDone, reflectionDone, phase, dueOrOverdue, habits, theme, navigation, toggleTask, toggleHabit, fireFeedback, enabledModules, pendingDoses, logMedication]);

  const quickActions: QuickAction[] = [
    { id: 'mood', icon: 'happy-outline', label: 'Log feeling', tone: theme.colors.accent, onPress: () => navigation.navigate('QuickMood') },
    { id: 'task', icon: 'add-circle-outline', label: 'Add task', tone: theme.colors.info, onPress: () => setComposerOpen(true) },
    { id: 'wellness', icon: 'heart-circle-outline', label: 'Wellness', tone: theme.colors.danger, onPress: () => navigation.navigate('Wellness') },
    ...(enabledModules.includes('medication')
      ? [{ id: 'med', icon: 'medical-outline' as const, label: 'Log meds', tone: theme.colors.info, onPress: () => setMedSheetOpen(true) }]
      : []),
    ...(enabledModules.includes('cycle')
      ? [{ id: 'period', icon: 'water-outline' as const, label: 'Log period', tone: theme.colors.warning, onPress: () => navigation.navigate('Cycle') }]
      : []),
    { id: 'note', icon: 'journal-outline', label: 'Reflect', tone: theme.colors.warning, onPress: () => navigation.navigate('Reflection') },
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

    hero: () =>
      !tasksLoaded ? (
        <Card key="hero" padding={20} style={styles.hero}>
          <View style={styles.heroRow}>
            <Skeleton width={92} height={92} radius={46} />
            <View style={styles.heroStats}>
              <Skeleton width="78%" height={14} />
              <Skeleton width="60%" height={14} />
              <Skeleton width="70%" height={14} />
            </View>
          </View>
        </Card>
      ) : (
        <FadeInView key="hero" style={styles.hero}>
          <Card padding={20}>
            <View style={styles.heroRow}>
              <ProgressRing
                progress={dayProgress}
                size={92}
                strokeWidth={8}
                label={`${Math.round(dayProgress * 100)}%`}
                caption="today"
              />
              <View style={styles.heroStats}>
                <HeroStat icon="checkmark-circle-outline" label="Tasks" value={`${overview.tasksCompleted}/${overview.tasksCompleted + overview.tasksDue}`} tone={theme.colors.info} onPress={() => navigation.navigate('Tabs', { screen: 'Tasks' })} />
                <HeroStat icon="repeat-outline" label="Habits" value={`${overview.habitsCompleted}/${overview.habitsTarget}`} tone={theme.colors.accent} onPress={() => navigation.navigate('Tabs', { screen: 'Habits' })} />
                <HeroStat icon="time-outline" label="Routines" value={`${overview.routinesCompleted}/${overview.routinesActive}`} tone={theme.colors.warning} onPress={() => navigation.navigate('Tabs', { screen: 'Routines' })} />
              </View>
            </View>
          </Card>
        </FadeInView>
      ),

    morning: () => {
      if (!showFullMorningCard) return null;
      const checkinEnabled = isEnabled('checkin');
      return (
        <View key="morning" style={isDesktop && checkinEnabled ? styles.grid2 : undefined}>
          <FadeInView delay={40} style={isDesktop && checkinEnabled ? [styles.section, styles.gridItem] : styles.section}>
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
        <FadeInView delay={100} style={isDesktop && tasksEnabled ? [styles.section, styles.gridItem] : styles.section}>
          <SectionHeader title="Right now" actionLabel="All routines" onAction={() => navigation.navigate('Tabs', { screen: 'Routines' })} />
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
        <View style={isDesktop && goalsEnabled ? [styles.section, styles.gridItem] : styles.section}>
          <SectionHeader
            title="Habit rhythm"
            caption={overview.habitsTarget > 0 ? `${overview.habitsCompleted} of ${overview.habitsTarget} done` : 'No habits yet'}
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
                  onToggle={() => { toggleTask(task.id); fireFeedback('taskComplete'); }}
                  onPress={() => { setEditingTask(task); setComposerOpen(true); }}
                  onEdit={() => { setEditingTask(task); setComposerOpen(true); }}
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
      {/* Greeting + customize */}
      <View style={styles.header}>
        <View style={styles.greeting}>
          <Text variant="caption" color="textMuted">
            {formatLongDate()}
          </Text>
          <Text variant="title">
            {greeting()}, {firstName}.
          </Text>
        </View>
        <View style={styles.headerActions}>
          <IconButton
            icon="options-outline"
            tone="soft"
            size={18}
            accessibilityLabel="Customize dashboard"
            onPress={() => navigation.navigate('CustomizeDashboard')}
          />
          <Pressable onPress={() => navigation.navigate('Profile')} accessibilityLabel="Open profile">
            <Avatar name={profile?.displayName ?? 'You'} />
          </Pressable>
        </View>
      </View>

      {/* Persistent morning artifacts — intention, gratitudes, affirmation.
          Renders nothing when the ritual hasn't been done. */}
      {morningDone && (
        <FadeInView style={styles.bannerWrap}>
          <MorningArtifacts variant={isDesktop ? 'panel' : 'strip'} />
        </FadeInView>
      )}

      {/* Intention banner — subtle secondary reminder when morning is done,
          outside morning hours. Kept for continuity; MorningArtifacts is the
          richer surface. */}
      {showIntentionBanner && !morningDone && (
        <FadeInView style={styles.bannerWrap}>
          <IntentionBanner onPress={() => navigation.navigate('MorningMindset')} />
        </FadeInView>
      )}

      {/* Up Next — prioritised actions. Collapsed by default so the dashboard
          stays scannable; users tap "View more" to see the full queue. */}
      <FadeInView delay={20} style={[styles.section, styles.upNextSection]}>
        <SectionHeader title="Up next" />
        <UpNextCard
          items={
            upNextExpanded
              ? upNextItems
              : upNextItems.slice(0, UP_NEXT_COLLAPSED_LIMIT)
          }
        />
        {upNextItems.length > UP_NEXT_COLLAPSED_LIMIT && (
          <Pressable
            onPress={() => setUpNextExpanded((v) => !v)}
            hitSlop={8}
            style={styles.viewMore}
            accessibilityRole="button"
            accessibilityLabel={upNextExpanded ? 'Show less' : 'Show more'}
          >
            <Ionicons
              name={upNextExpanded ? 'chevron-up' : 'chevron-down'}
              size={14}
              color={theme.colors.accentDeep}
            />
            <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
              {upNextExpanded
                ? 'Show less'
                : `View ${upNextItems.length - UP_NEXT_COLLAPSED_LIMIT} more`}
            </Text>
          </Pressable>
        )}
      </FadeInView>

      {/* Render enabled sections in user-defined order */}
      {orderedSections.map((s) => {
        // Skip evening here if it's already rendered prominently above
        if (s.id === 'evening' && showEveningProminent) return null;
        return sectionRenderers[s.id]?.();
      })}

      <TaskComposer
        visible={composerOpen}
        task={editingTask}
        onClose={() => { setComposerOpen(false); setEditingTask(null); }}
        defaultDueToday={!editingTask}
      />

      <QuickMedLogSheet visible={medSheetOpen} onClose={() => setMedSheetOpen(false)} />

      <HabitSkipSheet
        habit={skipHabit}
        date={todayISO()}
        onClose={() => setSkipHabit(null)}
      />
    </Screen>
  );
}

const HeroStat = memo(function HeroStat({
  icon,
  label,
  value,
  tone,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  tone: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.heroStat, pressed && onPress ? { opacity: 0.55 } : null]}
    >
      <View style={[styles.heroStatDot, { backgroundColor: tone }]} />
      <View style={{ flex: 1 }}>
        <Text variant="caption" color="textMuted">
          {label}
        </Text>
        <Text variant="bodyStrong">{value}</Text>
      </View>
      <Ionicons name={icon} size={16} color={tone} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    marginBottom: spacing.xl,
  },
  greeting: { gap: spacing.xs, flex: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  trayWrap: { marginBottom: spacing.md },
  bannerWrap: { marginBottom: spacing.sm },
  hero: { marginBottom: spacing.lg },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
  heroStats: { flex: 1, gap: spacing.md },
  heroStat: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroStatDot: { width: 8, height: 8, borderRadius: 4 },
  section: { marginTop: spacing.xl, gap: spacing.md },
  upNextSection: { paddingBottom: spacing.md },
  grid2: { flexDirection: 'row', gap: spacing.lg },
  gridItem: { flex: 1 },
  listCard: { paddingHorizontal: spacing.md },
  tasksScroll: { maxHeight: 360 },
  viewMore: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'center',
    paddingVertical: spacing.sm,
  },
  emptyInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 18,
    paddingHorizontal: spacing.sm,
  },
});
