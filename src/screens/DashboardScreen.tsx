import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useMemo, useState } from 'react';
import { type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { SyncIndicator } from '@/components/SyncIndicator';
import { Text } from '@/components/Text';
import { TASK_CATEGORIES } from '@/constants/tasks';
import { spacing } from '@/constants/theme';
import {
  ActiveRoutineCard,
  AlertBar,
  buildAgenda,
  DashboardColumns,
  DashboardHero,
  HabitComposer,
  HabitSkipSheet,
  HabitStepper,
  MorningArtifacts,
  type QuickAction,
  QuickActionsCard,
  TaskComposer,
  TaskRow,
  TodayAgenda,
  UpNextPanel,
} from '@/features';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';
import { useDailyOverview } from '@/hooks/useDailyOverview';
import { useGraceStreak } from '@/hooks/useGraceStreak';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useAuthStore } from '@/store/authStore';
import { useHabitsStore } from '@/store/habitsStore';
import { selectTodayMorning, useMorningStore } from '@/store/morningStore';
import { selectTodayReflection, useReflectionStore } from '@/store/reflectionStore';
import { selectRitualSkipped, useRitualSkipStore } from '@/store/ritualSkipStore';
import { selectActiveRoutines, useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { selectDueOrOverdue, useTasksStore } from '@/store/tasksStore';
import { useTimeOfDay, useToday } from '@/store/todayStore';
import { useUndoStore } from '@/store/undoStore';
import type { Habit, Task as TaskType } from '@/types';
import {
  formatLongDate,
  greeting,
  isHabitDueOn,
  isPeriodComplete,
  parseQuickTask,
  periodCompletions,
  skipOn,
  todayISO,
} from '@/utils';

type Nav = NativeStackNavigationProp<AppStackParamList>;

/** How many task rows the dashboard shows inline before deferring to the Tasks
 *  tab. Kept small so the card never turns into a scroll-trap (audit H4). */
const MAX_INLINE_TASKS = 6;

/** Column count from the *measured* content width (not the window — the
 *  dashboard sits beside a 240px sidebar on web, and `Screen` caps its content
 *  at 960px minus 64px padding ≈ 896px, so three columns must fit within that
 *  ceiling). */
function columnsForWidth(width: number): 1 | 2 | 3 {
  // Capped at two columns — three read too squashed beside the sidebar.
  if (width >= 620) return 2;
  return 1;
}

export function DashboardScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const { isDesktop } = useResponsive();

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskType | null>(null);
  const [skipHabit, setSkipHabit] = useState<Habit | null>(null);
  const [habitComposerOpen, setHabitComposerOpen] = useState(false);
  // Mobile-only: the "Up next" agenda lives in a side panel you open on demand
  // instead of the first block in the phone stack.
  const [upNextOpen, setUpNextOpen] = useState(false);
  // Measured width of the content area, feeding the responsive column count.
  // Seeded from the window breakpoint so the first paint isn't visibly wrong.
  const [contentWidth, setContentWidth] = useState(isDesktop ? 960 : 375);
  const onMeasure = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setContentWidth((prev) => (Math.abs(prev - w) > 1 ? w : prev));
  }, []);
  const columns = columnsForWidth(contentWidth);

  const profile = useAuthStore((s) => s.profile);
  const overview = useDailyOverview();
  const dueOrOverdue = useTasksStore(selectDueOrOverdue);
  const tasks = useTasksStore((s) => s.tasks);
  const addTask = useTasksStore((s) => s.add);
  const toggleTask = useTasksStore((s) => s.toggle);
  const removeTask = useTasksStore((s) => s.remove);
  const restoreTask = useTasksStore((s) => s.restore);
  const pushUndo = useUndoStore((s) => s.push);
  const tasksLoaded = useTasksStore((s) => s.loaded);
  const customCats = useSettingsStore((s) => s.customTaskCategories);
  const habits = useHabitsStore((s) => s.habits);
  const incrementHabit = useHabitsStore((s) => s.increment);
  const decrementHabit = useHabitsStore((s) => s.decrement);
  const clearHabitSkip = useHabitsStore((s) => s.clearSkip);
  const routines = useRoutinesStore(selectActiveRoutines);
  const morningDone = useMorningStore(selectTodayMorning);
  const reflectionDone = useReflectionStore(selectTodayReflection);
  const timeOfDay = useTimeOfDay();
  // Subscribe to the current calendar day so the whole dashboard re-renders when
  // it rolls over at midnight (timeOfDay stays 'night' across midnight, so the
  // time-of-day subscription alone would never fire the rollover).
  const today = useToday();
  const morningSkipped = useRitualSkipStore(selectRitualSkipped('morning', today));
  const eveningSkipped = useRitualSkipStore(selectRitualSkipped('evening', today));
  const skipRitual = useRitualSkipStore((s) => s.skip);
  const { fire: fireFeedback } = useCompletionFeedback();

  const firstName = profile?.displayName?.split(' ')[0] ?? 'there';

  const dayProgress = useMemo(() => {
    const habitRatio = overview.habitsTarget ? overview.habitsCompleted / overview.habitsTarget : 0;
    const routineRatio = overview.routinesActive
      ? overview.routinesCompleted / overview.routinesActive
      : 0;
    const totalTasks = overview.tasksDue + overview.tasksCompleted;
    const taskRatio = totalTasks > 0 ? overview.tasksCompleted / totalTasks : 0;
    return (habitRatio + routineRatio + taskRatio) / 3;
  }, [overview]);

  // ── Stable handlers ────────────────────────────────────────────────────────
  const openComposer = useCallback((task?: TaskType) => {
    setEditingTask(task ?? null);
    setComposerOpen(true);
  }, []);
  const openHabitComposer = useCallback(() => setHabitComposerOpen(true), []);
  const onOpenMorning = useCallback(() => navigation.navigate('MorningMindset'), [navigation]);
  const onOpenReflection = useCallback(() => navigation.navigate('Reflection'), [navigation]);
  const onOpenQuickMood = useCallback(() => navigation.navigate('QuickMood'), [navigation]);
  const onOpenJournal = useCallback(() => navigation.navigate('Journal'), [navigation]);
  const onOpenHistory = useCallback(
    () => navigation.navigate('Tabs', { screen: 'History' }),
    [navigation],
  );
  const onOpenRoutineBuilder = useCallback(
    () => navigation.navigate('RoutineBuilder'),
    [navigation],
  );
  const onOpenHabitsTab = useCallback(
    () => navigation.navigate('Tabs', { screen: 'Habits' }),
    [navigation],
  );
  const onOpenTasksTab = useCallback(
    () => navigation.navigate('Tabs', { screen: 'Tasks' }),
    [navigation],
  );
  const onOpenHabit = useCallback(
    (habit: Habit) => navigation.navigate('HabitDetail', { habitId: habit.id }),
    [navigation],
  );
  const onCompleteTask = useCallback(
    (task: TaskType) => {
      void toggleTask(task.id);
      fireFeedback('taskComplete');
    },
    [toggleTask, fireFeedback],
  );
  const onIncrementHabit = useCallback(
    (id: string) => {
      void incrementHabit(id);
      fireFeedback('habitLogged');
    },
    [incrementHabit, fireFeedback],
  );
  const onDecrementHabit = useCallback((id: string) => void decrementHabit(id), [decrementHabit]);
  const onClearHabitSkip = useCallback(
    (id: string) => void clearHabitSkip(id, today),
    [clearHabitSkip, today],
  );
  const onOpenRoutinePlayer = useCallback(
    (routineId: string) => navigation.navigate('RoutinePlayer', { routineId }),
    [navigation],
  );

  const quickAddTask = useCallback(
    (raw: string) => {
      // Natural-language capture: "email Sam tomorrow 9am #work !high" fills in
      // date, time, category, priority and recurrence; anything not recognised
      // stays in the title. Unset fields fall back to a task due today.
      const parsed = parseQuickTask(raw, [...TASK_CATEGORIES, ...customCats]);
      void addTask({
        title: parsed.title,
        category: parsed.category ?? 'personal',
        priority: parsed.priority ?? 'none',
        recurrence: parsed.recurrence ?? 'none',
        recurrenceDays: parsed.recurrenceDays,
        dueDate: parsed.dueDate ?? today,
        dueTime: parsed.dueTime,
        tags: parsed.tags,
        estimateMinutes: parsed.estimateMinutes,
      });
      fireFeedback('taskComplete');
    },
    [addTask, fireFeedback, today, customCats],
  );

  const confirmDeleteTask = useCallback(
    (task: TaskType) => {
      // Optimistic delete with undo toast — reversible for 5s, so no dialog.
      void removeTask(task.id);
      pushUndo(`Deleted "${task.title}"`, () => void restoreTask(task));
    },
    [removeTask, restoreTask, pushUndo],
  );

  const agenda = useMemo(
    () =>
      buildAgenda({
        routines,
        tasks,
        habits,
        today,
        phase: timeOfDay,
        morningDone: !!morningDone,
        reflectionDone: !!reflectionDone,
        morningSkipped,
        eveningSkipped,
      }),
    [
      routines,
      tasks,
      habits,
      today,
      timeOfDay,
      morningDone,
      reflectionDone,
      morningSkipped,
      eveningSkipped,
    ],
  );

  // ── Quick actions (shared by the desktop rail card and the mobile FAB) ───────
  const quickActions: QuickAction[] = useMemo(
    () => [
      {
        id: 'task',
        icon: 'add-circle-outline',
        label: 'Add task',
        tone: theme.colors.info,
        onPress: () => openComposer(),
      },
      {
        id: 'habit',
        icon: 'repeat-outline',
        label: 'Add habit',
        tone: theme.colors.accent,
        onPress: openHabitComposer,
      },
      {
        id: 'routine',
        icon: 'time-outline',
        label: 'Add routine',
        tone: theme.colors.success,
        onPress: onOpenRoutineBuilder,
      },
      {
        id: 'mood',
        icon: 'happy-outline',
        label: 'Log mood',
        tone: theme.colors.accentDeep,
        onPress: onOpenQuickMood,
      },
      {
        id: 'journal',
        icon: 'book-outline',
        label: 'Journal',
        tone: theme.colors.warning,
        onPress: onOpenJournal,
      },
      {
        id: 'history',
        icon: 'time-outline',
        label: 'History',
        tone: theme.colors.textMuted,
        onPress: onOpenHistory,
      },
    ],
    [
      theme,
      openComposer,
      openHabitComposer,
      onOpenRoutineBuilder,
      onOpenQuickMood,
      onOpenJournal,
      onOpenHistory,
    ],
  );

  // ── Blocks: every card defined exactly once, keyed by a stable id ────────────
  // The Up Next agenda is shared by the desktop rail and the mobile side panel.
  const agendaNode = (
    <TodayAgenda
      items={agenda}
      today={today}
      onOpenRoutine={onOpenRoutinePlayer}
      onOpenTask={openComposer}
      onToggleTask={onCompleteTask}
      onOpenHabit={onOpenHabit}
      onIncrementHabit={onIncrementHabit}
      onDecrementHabit={onDecrementHabit}
      onClearHabitSkip={onClearHabitSkip}
      onSkipHabit={(habit) => setSkipHabit(habit)}
      onOpenMorning={onOpenMorning}
      onOpenReflection={onOpenReflection}
      onSkipMorning={() => skipRitual('morning', today)}
      onSkipReflection={() => skipRitual('evening', today)}
    />
  );

  const blocks: Partial<Record<string, React.ReactNode>> = {
    agenda: (
      <View style={styles.section}>
        <SectionHeader
          title="Up next"
          caption={agenda.length > 0 ? 'ordered by time' : undefined}
        />
        {agendaNode}
      </View>
    ),

    tasks: (
      <TasksBlock
        tasks={dueOrOverdue}
        onAdd={() => openComposer()}
        onQuickAdd={quickAddTask}
        onToggle={onCompleteTask}
        onOpen={openComposer}
        onDelete={confirmDeleteTask}
        onViewAll={onOpenTasksTab}
      />
    ),

    habits: (
      <HabitsBlock
        habits={habits}
        onIncrement={onIncrementHabit}
        onDecrement={onDecrementHabit}
        onClearSkip={(id) => void clearHabitSkip(id, today)}
        onPressHabit={onOpenHabit}
        onViewAll={onOpenHabitsTab}
      />
    ),

    // The morning's intention, gratitudes and affirmation stay pinned all day
    // once they're written. Renders nothing before the ritual is done.
    morning: <MorningArtifacts />,

    routinesToday: (
      <View style={styles.section}>
        <SectionHeader
          title="Right now"
          actionLabel="All"
          onAction={() => navigation.navigate('Tabs', { screen: 'Routines' })}
        />
        <ActiveRoutineCard
          onOpen={onOpenRoutinePlayer}
          onBuild={() => navigation.navigate('RoutineBuilder')}
        />
      </View>
    ),

    // Quick actions live at the top of the main column on every layout, so the
    // single-column FAB is no longer needed.
    quickActions: (
      <View style={styles.section}>
        <SectionHeader title="Quick actions" />
        <QuickActionsCard actions={quickActions} />
      </View>
    ),

    stats: (
      <View style={styles.section}>
        <SectionHeader title="Today at a glance" />
        <DashboardHero
          loaded={tasksLoaded}
          dayProgress={dayProgress}
          tasksCompleted={overview.tasksCompleted}
          tasksDue={overview.tasksDue}
          habitsCompleted={overview.habitsCompleted}
          habitsTarget={overview.habitsTarget}
          onPressTasks={onOpenTasksTab}
          onPressHabits={onOpenHabitsTab}
        />
      </View>
    ),
  };

  // ── Column plans: the day's working surface in one wide column (morning
  //    artifacts → Today at a glance → quick actions → tasks → habits →
  //    routines), with Up Next in a wider right rail. Mood lives inside quick
  //    actions only. See DashboardColumns for how these collapse to one stack.
  //    On mobile Up Next is a side panel (see UpNextPanel), not part of the
  //    stack. ───────────────────────────────────────────────────────────────────
  const left = ['morning', 'stats', 'quickActions', 'tasks', 'habits', 'routinesToday'];
  const center: string[] = [];
  const right = ['agenda'];
  const mobileOrder = ['morning', 'stats', 'quickActions', 'tasks', 'habits', 'routinesToday'];

  return (
    <View style={styles.root}>
      {/* Fluid on desktop so the three columns span the content area rather than
          sitting in a centred 960px box with dead space around them. */}
      <Screen scroll fluid={isDesktop}>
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
            {columns === 1 && (
              <IconButton
                icon="today-outline"
                tone="soft"
                onPress={() => setUpNextOpen(true)}
                accessibilityLabel="Open Up next"
              />
            )}
            <SyncIndicator />
            <Pressable
              onPress={() => navigation.navigate('Profile')}
              accessibilityRole="button"
              accessibilityLabel="Open profile"
              hitSlop={theme.interaction.hitSlop}
            >
              <Avatar name={profile?.displayName ?? 'You'} />
            </Pressable>
          </View>
        </View>

        <AlertBar
          today={today}
          onViewTasks={onOpenTasksTab}
          onViewMorning={onOpenMorning}
          onViewReflection={onOpenReflection}
          onSkipRitual={skipRitual}
        />

        <View onLayout={onMeasure}>
          <DashboardColumns
            columns={columns}
            blocks={blocks}
            left={left}
            center={center}
            right={right}
            mobileOrder={mobileOrder}
          />
        </View>
      </Screen>

      <TaskComposer
        visible={composerOpen}
        task={editingTask}
        onClose={() => {
          setComposerOpen(false);
          setEditingTask(null);
        }}
        defaultDueToday={!editingTask}
      />

      <HabitComposer visible={habitComposerOpen} onClose={() => setHabitComposerOpen(false)} />

      <HabitSkipSheet habit={skipHabit} date={today} onClose={() => setSkipHabit(null)} />

      {/* Mobile-only: Up Next lives in a side panel you open from the header. */}
      <UpNextPanel
        visible={columns === 1 && upNextOpen}
        title="Up next"
        onClose={() => setUpNextOpen(false)}
      >
        {agendaNode}
      </UpNextPanel>
    </View>
  );
}

/** Today's due + overdue tasks, capped so the card never becomes a scroll-trap. */
function TasksBlock({
  tasks,
  onAdd,
  onQuickAdd,
  onToggle,
  onOpen,
  onDelete,
  onViewAll,
}: {
  tasks: TaskType[];
  onAdd: () => void;
  /** Inline one-line add — creates a task due today straight from the dashboard. */
  onQuickAdd: (title: string) => void;
  onToggle: (task: TaskType) => void;
  onOpen: (task: TaskType) => void;
  onDelete: (task: TaskType) => void;
  onViewAll: () => void;
}) {
  const theme = useTheme();
  const [draft, setDraft] = useState('');
  const shown = tasks.slice(0, MAX_INLINE_TASKS);
  const overflow = tasks.length - shown.length;

  const submitDraft = () => {
    const title = draft.trim();
    if (!title) return;
    onQuickAdd(title);
    setDraft('');
  };

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Today's tasks"
        caption={tasks.length > 0 ? `${tasks.length} left` : undefined}
        actionLabel="More"
        onAction={onAdd}
      />
      <Input
        value={draft}
        onChangeText={setDraft}
        placeholder="Add a task — try “email Sam tomorrow 9am”"
        icon="add-circle-outline"
        returnKeyType="done"
        onSubmitEditing={submitDraft}
        accessibilityLabel="Quick add a task — supports dates, times, #category and !priority"
      />
      <Card padding={spacing.xs} style={styles.listCard}>
        {tasks.length === 0 ? (
          <View style={styles.emptyInline}>
            <Ionicons name="sunny-outline" size={18} color={theme.colors.textMuted} />
            <Text variant="body" color="textMuted">
              Nothing due — a clear, open day.
            </Text>
          </View>
        ) : (
          <>
            {shown.map((task, i) => (
              <View key={task.id}>
                {i > 0 && <Divider />}
                <TaskRow
                  task={task}
                  onToggle={() => onToggle(task)}
                  onPress={() => onOpen(task)}
                  onEdit={() => onOpen(task)}
                  onDelete={() => onDelete(task)}
                />
              </View>
            ))}
            {overflow > 0 && (
              <Pressable
                onPress={onViewAll}
                accessibilityRole="button"
                accessibilityLabel={`View all tasks, ${overflow} more`}
                style={({ pressed }) => [
                  styles.overflowRow,
                  pressed && { opacity: theme.interaction.pressedOpacity },
                ]}
              >
                <Text variant="caption" color="accentDeep">
                  +{overflow} more in Tasks
                </Text>
              </Pressable>
            )}
          </>
        )}
      </Card>
    </View>
  );
}

/** How many habit rows the dashboard shows inline before deferring to the
 *  Habits tab — same ceiling as tasks so the two cards read alike. */
const MAX_INLINE_HABITS = 6;

/** Today's due habits rendered task-style: a stepper + name + meta per row,
 *  mirroring TasksBlock so both rhythm cards share a look and behaviour. */
function HabitsBlock({
  habits,
  onIncrement,
  onDecrement,
  onClearSkip,
  onPressHabit,
  onViewAll,
}: {
  habits: Habit[];
  onIncrement: (id: string) => void;
  onDecrement: (id: string) => void;
  onClearSkip: (id: string) => void;
  onPressHabit: (habit: Habit) => void;
  onViewAll: () => void;
}) {
  const theme = useTheme();
  const streakOf = useGraceStreak();
  const today = todayISO();
  const due = habits
    .filter((h) => !h.archived && isHabitDueOn(h, today))
    .sort((a, b) => Number(isPeriodComplete(a, today)) - Number(isPeriodComplete(b, today)));
  const shown = due.slice(0, MAX_INLINE_HABITS);
  const overflow = due.length - shown.length;
  const active = due.filter((h) => !skipOn(h, today));
  const done = active.filter((h) => isPeriodComplete(h, today)).length;

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Today's habits"
        caption={due.length > 0 ? `${done} of ${active.length} done` : undefined}
        actionLabel="All"
        onAction={onViewAll}
      />
      <Card padding={spacing.xs} style={styles.listCard}>
        {due.length === 0 ? (
          <View style={styles.emptyInline}>
            <Ionicons name="repeat-outline" size={18} color={theme.colors.textMuted} />
            <Text variant="body" color="textMuted">
              No habits due today.
            </Text>
          </View>
        ) : (
          <>
            {shown.map((habit, i) => {
              const target = Math.max(1, habit.targetPerPeriod);
              const logged = periodCompletions(habit, today);
              const streak = streakOf(habit);
              const meta =
                target > 1
                  ? `${logged}/${target}${habit.unit ? ` ${habit.unit}` : ''}`
                  : streak > 0
                    ? `${streak}-day streak`
                    : 'Daily habit';
              return (
                <View key={habit.id}>
                  {i > 0 && <Divider />}
                  <View style={styles.habitRow}>
                    <HabitStepper
                      habit={habit}
                      date={today}
                      size={36}
                      onIncrement={() => onIncrement(habit.id)}
                      onDecrement={() => onDecrement(habit.id)}
                      onClearSkip={() => onClearSkip(habit.id)}
                    />
                    <Pressable
                      style={styles.habitMain}
                      onPress={() => onPressHabit(habit)}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${habit.name}`}
                    >
                      <Text variant="bodyStrong" numberOfLines={1}>
                        {habit.name}
                      </Text>
                      <Text variant="caption" color="textMuted" numberOfLines={1}>
                        {meta}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
            {overflow > 0 && (
              <Pressable
                onPress={onViewAll}
                accessibilityRole="button"
                accessibilityLabel={`View all habits, ${overflow} more`}
                style={({ pressed }) => [
                  styles.overflowRow,
                  pressed && { opacity: theme.interaction.pressedOpacity },
                ]}
              >
                <Text variant="caption" color="accentDeep">
                  +{overflow} more in Habits
                </Text>
              </Pressable>
            )}
          </>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    marginBottom: spacing['2xl'],
  },
  greeting: { gap: spacing.xs, flex: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  section: { gap: spacing.md },
  listCard: { paddingHorizontal: spacing.md },
  emptyInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.sm,
  },
  habitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: spacing.sm,
  },
  habitMain: { flex: 1, gap: 3 },
  overflowRow: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
  },
});
