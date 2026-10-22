import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { Skeleton } from '@/components/Skeleton';
import { SkipButton } from '@/components/SkipButton';
import { SyncIndicator } from '@/components/SyncIndicator';
import { Text } from '@/components/Text';
import { cadenceLabel } from '@/constants/habits';
import { radius } from '@/constants/theme';
import { spacing } from '@/constants/theme';
import {
  AlertBar,
  buildAgenda,
  DashboardColumns,
  DashboardHero,
  EveningReflectionCard,
  HabitComposer,
  HabitSkipSheet,
  HabitStepper,
  MorningArtifacts,
  PlanDaySheet,
  type QuickActionGroup,
  QuickActionsCard,
  QuickCapture,
  RescheduleSheet,
  RoutineSwapSheet,
  TaskActionsSheet,
  TaskComposer,
  TaskRow,
  TaskSkipSheet,
  TodayAgenda,
  TWO_COLUMN_MIN_WIDTH,
} from '@/features';
import { changeTasksWithUndo, deleteTasksWithUndo } from '@/features/tasks/taskUndo';
import { WeeklyReviewCard } from '@/features/tasks/WeeklyReviewCard';
import { useCompletionGrace } from '@/hooks/useCompletionGrace';
import { useDailyOverview } from '@/hooks/useDailyOverview';
import { useGraceStreak } from '@/hooks/useGraceStreak';
import { useLinger } from '@/hooks/useLinger';
import { useResponsive } from '@/hooks/useResponsive';
import { useScrollAnchor } from '@/hooks/useScrollAnchor';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useAppDayStore } from '@/store/appDayStore';
import { useAuthStore } from '@/store/authStore';
import { selectStateFor, useDailyStateStore } from '@/store/dailyStateStore';
import { useHabitsStore } from '@/store/habitsStore';
import { selectRitualSkipped, useRitualSkipStore } from '@/store/ritualSkipStore';
import {
  routineTotalMinutes,
  selectActiveRoutines,
  startedTimeToday,
  useRoutinesStore,
} from '@/store/routinesStore';
import {
  isCompletedToday,
  type NewTaskInput,
  selectDashboardTasks,
  useTasksStore,
} from '@/store/tasksStore';
import { useTimeOfDay, useToday } from '@/store/todayStore';
import { DAY_UNDO_ICON, useUndoStore } from '@/store/undoStore';
import { logTap } from '@/store/usageLog';
import type { Habit, Routine, Task as TaskType } from '@/types';
import {
  animateLayout,
  compareHabitsForDay,
  compareTasksForDay,
  dayCount,
  dayInWords,
  formatLongDate,
  formatTimeLabel,
  greeting,
  habitsForDay,
  isPeriodComplete,
  isPlannedOn,
  isSpanCadence,
  isTaskHandledOn,
  isTaskSetAsideOn,
  periodCompletions,
  routineDayState,
  routineTallyCaption,
  setAsideEntryOn,
  skipOn,
  spanWord,
  tallyRoutineDays,
  taskAsOn,
  todayISO,
} from '@/utils';
import { isRecurring, logForDate, type TaskOccurrence } from '@/utils/recurrence';

type Nav = NativeStackNavigationProp<AppStackParamList>;

/** How many task rows the dashboard shows inline before deferring to the Tasks
 *  tab. Kept small so the card never turns into a scroll-trap (audit H4). */
const MAX_INLINE_TASKS = 6;

/** Column count from the *measured* content width (not the window — the
 *  dashboard sits beside a 240px sidebar on web, and `Screen` caps its content
 *  at 960px minus 64px padding ≈ 896px, so three columns must fit within that
 *  ceiling). */
function columnsForWidth(width: number): 1 | 2 | 3 {
  // Capped at two columns — three read too squashed beside the sidebar. Two
  // only once both fit at their minimum: the old 620px cut-off left the main
  // column 140–180px beside the agenda rail, and its cards spilled into it.
  if (width >= TWO_COLUMN_MIN_WIDTH) return 2;
  return 1;
}

export function DashboardScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const { isDesktop } = useResponsive();
  // Logging a habit re-sorts the habits block; keep the page where it was.
  const { preserveScroll, anchorProps } = useScrollAnchor();

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskType | null>(null);
  const [skipHabit, setSkipHabit] = useState<Habit | null>(null);
  const [skipOccurrence, setSkipOccurrence] = useState<TaskOccurrence | null>(null);
  const [actionTask, setActionTask] = useState<TaskType | null>(null);
  const [rescheduleTask, setRescheduleTask] = useState<TaskType | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  // What a capture line had read, when its "More details" opened the form.
  const [captureDraft, setCaptureDraft] = useState<NewTaskInput | undefined>(undefined);
  const [swapRoutine, setSwapRoutine] = useState<Routine | null>(null);
  const [habitComposerOpen, setHabitComposerOpen] = useState(false);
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
  const dueOrOverdue = useTasksStore(selectDashboardTasks);
  const tasks = useTasksStore((s) => s.tasks);
  const toggleTask = useTasksStore((s) => s.toggle);
  const rescheduleTaskTo = useTasksStore((s) => s.reschedule);
  const planTasksFor = useTasksStore((s) => s.planFor);
  const setTasksSomeday = useTasksStore((s) => s.setSomeday);
  const pushUndo = useUndoStore((s) => s.push);
  const tasksLoaded = useTasksStore((s) => s.loaded);
  const habits = useHabitsStore((s) => s.habits);
  const incrementHabit = useHabitsStore((s) => s.increment);
  const decrementHabit = useHabitsStore((s) => s.decrement);
  const clearHabitSkip = useHabitsStore((s) => s.clearSkip);
  const routines = useRoutinesStore(selectActiveRoutines);
  const skipRoutineToday = useRoutinesStore((s) => s.skipToday);
  const unskipRoutineToday = useRoutinesStore((s) => s.unskipToday);
  const swapRoutineToday = useRoutinesStore((s) => s.swapToday);
  const unswapRoutineToday = useRoutinesStore((s) => s.unswapToday);
  const timeOfDay = useTimeOfDay();
  // Subscribe to the current calendar day so the whole dashboard re-renders when
  // it rolls over at midnight (timeOfDay stays 'night' across midnight, so the
  // time-of-day subscription alone would never fire the rollover).
  const today = useToday();
  // The agenda's ritual rows are the *check-ins*, so "done" is a recorded state
  // entry — not a page of gratitude. The writing practices never appear as
  // something outstanding on the timeline.
  const morningDone = useDailyStateStore(selectStateFor(today, 'morning'));
  const reflectionDone = useDailyStateStore(selectStateFor(today, 'evening'));
  const morningSkipped = useRitualSkipStore(selectRitualSkipped('morning', today));
  const eveningSkipped = useRitualSkipStore(selectRitualSkipped('evening', today));
  const closeDay = useAppDayStore((s) => s.closeDay);
  const skipRitual = useRitualSkipStore((s) => s.skip);
  const unskipRitual = useRitualSkipStore((s) => s.unskip);
  const { linger: lingeringHabits, hold: holdHabit } = useLinger();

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
  // A task tap opens its page; the edit form is the page's Edit, and the row's.
  const openTask = useCallback(
    (task: TaskType) => navigation.navigate('TaskDetail', { taskId: task.id }),
    [navigation],
  );
  const openHabitComposer = useCallback(() => setHabitComposerOpen(true), []);
  const onOpenMorning = useCallback(() => navigation.navigate('MorningMindset'), [navigation]);
  // The prompts open the 30-second check-in; the writing practices are reachable
  // from the quick actions and are never prompted. See `StateCheckInScreen`.
  const onOpenMorningCheckIn = useCallback(
    () => navigation.navigate('StateCheckIn', { slot: 'morning' }),
    [navigation],
  );
  const onOpenMiddayCheckIn = useCallback(
    () => navigation.navigate('StateCheckIn', { slot: 'midday' }),
    [navigation],
  );
  const onOpenEveningCheckIn = useCallback(
    () => navigation.navigate('StateCheckIn', { slot: 'evening' }),
    [navigation],
  );
  const onOpenReflection = useCallback(() => navigation.navigate('Reflection'), [navigation]);
  /**
   * "Check in", resolved against the clock: the morning slot until 11:00, the
   * midday slot through the middle of the day, the evening slot from 18:00.
   * The same boundaries the prompts use, so the button and the prompt can never
   * disagree about which check-in is current.
   *
   * All three go to the same screen. The middle of the day used to open the
   * separate mood check-in instead — different questions, a different table,
   * and a different-looking screen behind a button that said the same word.
   */
  const onOpenSlotCheckIn = useCallback(() => {
    if (timeOfDay === 'morning') onOpenMorningCheckIn();
    else if (timeOfDay === 'evening' || timeOfDay === 'night') onOpenEveningCheckIn();
    else onOpenMiddayCheckIn();
  }, [timeOfDay, onOpenMorningCheckIn, onOpenEveningCheckIn, onOpenMiddayCheckIn]);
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
  const onOpenRoutinesTab = useCallback(
    () => navigation.navigate('Tabs', { screen: 'Routines' }),
    [navigation],
  );
  const onOpenHabit = useCallback(
    (habit: Habit) => navigation.navigate('HabitDetail', { habitId: habit.id }),
    [navigation],
  );
  const onCompleteTask = useCallback(
    (task: TaskType) => {
      void toggleTask(task.id);
    },
    [toggleTask],
  );
  const onIncrementHabit = useCallback(
    (id: string) => {
      // Hold the agenda row open: the increment that completes a habit would
      // otherwise filter it out of the list on the very next render, cutting
      // off the animation the tap just started.
      holdHabit(id);
      preserveScroll();
      logTap('habit.tick');
      void incrementHabit(id);
    },
    [incrementHabit, holdHabit, preserveScroll],
  );
  const onDecrementHabit = useCallback((id: string) => void decrementHabit(id), [decrementHabit]);
  /** Skip a recurring task shown as a whole row: synthesise the occurrence for
   *  its current due date so the dashboard reuses the Tasks-tab skip sheet and
   *  its roll-forward logic. */
  const onSkipTask = useCallback(
    (task: TaskType) => {
      const date = task.dueDate ?? today;
      setSkipOccurrence({ task, date, log: logForDate(task, date), key: `${task.id}-${date}` });
    },
    [today],
  );
  const onClearHabitSkip = useCallback(
    (id: string) => void clearHabitSkip(id, today),
    [clearHabitSkip, today],
  );
  const onOpenRoutinePlayer = useCallback(
    (routineId: string) => navigation.navigate('RoutinePlayer', { routineId }),
    [navigation],
  );

  // Optimistic delete with undo toast — reversible for 5s, so no dialog. The
  // undo puts back the stored task, not this card's occurrence view of it,
  // which would have written one day's override into the whole series.
  const confirmDeleteTask = useCallback((task: TaskType) => deleteTasksWithUndo([task.id]), []);

  // Moved from the card's ⋯, with the toast to move it back. It opened the
  // whole edit form for this.
  const onPickReschedule = useCallback(
    (dueDate?: string) => {
      if (!rescheduleTask) return;
      const { id, title } = rescheduleTask;
      void changeTasksWithUndo(
        [id],
        dueDate ? `Moved “${title}” to ${dayInWords(dueDate)}` : `Took the date off “${title}”`,
        () => rescheduleTaskTo(id, dueDate),
      );
    },
    [rescheduleTask, rescheduleTaskTo],
  );

  // Routines scheduled for today (empty `days` = every day). Completed ones stay
  // in the list — unlike the agenda, this card is the day's whole routine
  // picture, not just what's left.
  const todayRoutines = useMemo(
    () =>
      // Same reading Up Next takes, minus its "still asking" clause: an empty
      // routine has nothing to run, so it belongs on neither surface, but a
      // *finished* one still belongs here. A routine standing in for another
      // today is due for that day even though its own schedule says otherwise —
      // it is part of this day's picture precisely because it took over a slot
      // in it.
      routines.filter((r) => r.steps.length > 0 && routineDayState(r, routines, today).due),
    // `today` re-runs this at midnight rollover.
    [routines, today],
  );

  const onSkipRoutineToday = useCallback(
    (routine: Routine) => {
      void skipRoutineToday(routine.id);
      pushUndo(
        `Skipped ${routine.name} for today`,
        () => void unskipRoutineToday(routine.id),
        undefined,
        DAY_UNDO_ICON,
      );
    },
    [skipRoutineToday, unskipRoutineToday, pushUndo],
  );

  /** Run `substitute` in `original`'s place: record the swap, then open the
   *  substitute's player. Recording first means the day's plan already shows
   *  the replacement by the time the player is on screen. */
  const onSwapRoutine = useCallback(
    (original: Routine, substitute: Routine) => {
      void swapRoutineToday(original.id, substitute.id).then(() => {
        onOpenRoutinePlayer(substitute.id);
        pushUndo(
          `Running ${substitute.name} instead of ${original.name}`,
          () => void unswapRoutineToday(original.id),
          undefined,
          DAY_UNDO_ICON,
        );
      });
    },
    [swapRoutineToday, unswapRoutineToday, onOpenRoutinePlayer, pushUndo],
  );

  const agenda = useMemo(
    () =>
      buildAgenda({
        routines,
        tasks,
        habits,
        linger: lingeringHabits,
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
      lingeringHabits,
    ],
  );

  // ── Quick actions (shared by the desktop rail card and the mobile FAB) ───────
  //
  // Two groups, because these are two different kinds of act: putting something
  // *into* the system, and recording how you are. One flat row of six made you
  // read all six to find either.
  const quickActionGroups: QuickActionGroup[] = useMemo(
    () => [
      {
        id: 'capture',
        label: 'Capture',
        actions: [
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
        ],
      },
      {
        id: 'record',
        label: 'Record',
        actions: [
          // One door, resolved against the clock — the morning check-in, the
          // midday one, the evening one. There used to be two buttons here,
          // "Check in" and "Log mood", which asked the same three questions on
          // the same scales and differed only in which table they wrote to.
          // That is an implementation detail, and it has no business being a
          // choice the user has to make at 7am.
          {
            id: 'checkin',
            icon: 'pulse-outline',
            label: 'Check in',
            tone: theme.colors.accentDeep,
            onPress: onOpenSlotCheckIn,
          },
          // Named for the act, not the hour. "Morning" means nothing at 3pm —
          // and writing a gratitude at 3pm is exactly the case these exist for.
          {
            id: 'gratitude',
            icon: 'partly-sunny-outline',
            label: 'Gratitude',
            tone: theme.colors.warning,
            onPress: onOpenMorning,
          },
          {
            id: 'reflect',
            icon: 'moon-outline',
            label: 'Reflect',
            tone: theme.colors.accent,
            onPress: onOpenReflection,
          },
        ],
      },
    ],
    [
      theme,
      openComposer,
      openHabitComposer,
      onOpenRoutineBuilder,
      onOpenSlotCheckIn,
      onOpenMorning,
      onOpenReflection,
    ],
  );

  // ── Blocks: every card defined exactly once, keyed by a stable id ────────────
  const agendaNode = (
    <TodayAgenda
      items={agenda}
      today={today}
      onOpenRoutine={onOpenRoutinePlayer}
      onOpenTask={openTask}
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
          caption={agenda.length > 0 ? 'overdue first, then by time' : undefined}
        />
        {agendaNode}
      </View>
    ),

    tasks: (
      <TasksBlock
        loaded={tasksLoaded}
        tasks={dueOrOverdue}
        onAdd={() => openComposer()}
        onToggle={onCompleteTask}
        onOpen={openTask}
        onEdit={openComposer}
        onSkip={onSkipTask}
        onMore={setActionTask}
        onDelete={confirmDeleteTask}
        onViewAll={onOpenTasksTab}
        onPlan={() => setPlanOpen(true)}
      />
    ),

    habits: (
      <HabitsBlock
        habits={habits}
        linger={lingeringHabits}
        preserveScroll={preserveScroll}
        onAdd={openHabitComposer}
        onIncrement={onIncrementHabit}
        onDecrement={onDecrementHabit}
        onClearSkip={(id) => void clearHabitSkip(id, today)}
        onSkip={(habit) => setSkipHabit(habit)}
        onPressHabit={onOpenHabit}
        onViewAll={onOpenHabitsTab}
      />
    ),

    routines: (
      <RoutinesBlock
        routines={todayRoutines}
        allRoutines={routines}
        onAdd={onOpenRoutineBuilder}
        onOpen={onOpenRoutinePlayer}
        onSwap={setSwapRoutine}
        onViewAll={onOpenRoutinesTab}
      />
    ),

    // The morning's intention, gratitudes and affirmation stay pinned all day
    // once they're written. Renders nothing before the ritual is done.
    morning: <MorningArtifacts onWrite={onOpenMorning} />,

    // The evening's optional half. Renders only in the evening, and only until
    // something is written — the check-in is what the day actually needs, and
    // it is prompted elsewhere.
    reflection: <EveningReflectionCard onOpen={onOpenReflection} />,

    // Quick actions live at the top of the main column on every layout, so the
    // single-column FAB is no longer needed.
    quickActions: (
      <View style={styles.section}>
        <SectionHeader title="Quick actions" />
        <QuickActionsCard groups={quickActionGroups} />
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
  //    artifacts → Today at a glance → quick actions → tasks → habits), with Up
  //    Next in a wider right rail. Mood lives inside quick actions only. See
  //    DashboardColumns for how these collapse to one stack.
  //
  //    The morning's artifacts lead on every layout. The intention you set this
  //    morning is the one thing on this screen you wrote to be *re-read* — it
  //    only works as a reminder if it is the first thing you meet when you open
  //    the app, and it renders nothing at all until the ritual is done, so on a
  //    morning before the ritual the agenda still leads.
  //
  //    Up Next follows it on mobile: it answers "what do I do now", which is
  //    the question the screen exists to answer, and it previously lived only
  //    behind a header icon — off-screen and undiscovered. Quick actions stay
  //    high because capture has to be fast; there is no FAB on this
  //    layout. ───────────────────────────────────────────────────────────────────
  const left = ['morning', 'reflection', 'stats', 'quickActions', 'tasks', 'habits', 'routines'];
  const center: string[] = [];
  const right = ['agenda'];
  const mobileOrder = [
    'morning',
    'reflection',
    'agenda',
    'quickActions',
    'tasks',
    'habits',
    'routines',
    'stats',
  ];

  return (
    <View style={styles.root}>
      {/* Fluid on desktop so the three columns span the content area rather than
          sitting in a centred 960px box with dead space around them. */}
      <Screen scroll fluid={isDesktop} {...anchorProps}>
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

        {/* The app opens here, so capture is one tap from opening it: type,
            Enter, and the keyboard stays up for the next. */}
        <View style={styles.capture}>
          <QuickCapture
            onMore={(draft) => {
              setCaptureDraft(draft);
              setEditingTask(null);
              setComposerOpen(true);
            }}
          />
        </View>

        <AlertBar
          today={today}
          onViewTasks={onOpenTasksTab}
          onViewMorning={onOpenMorningCheckIn}
          onViewReflection={onOpenEveningCheckIn}
          onViewCheckIn={onOpenMiddayCheckIn}
          onSkipRitual={skipRitual}
          onUnskipRitual={unskipRitual}
          // A day filled in after the fact goes to the evening slot: it is the
          // one that asks about the day as a whole rather than the moment.
          onViewDay={(date) => navigation.navigate('StateCheckIn', { slot: 'evening', date })}
          onCloseDay={closeDay}
        />

        {/* On the day the week starts: a few minutes to look at it (item 11). */}
        <WeeklyReviewCard onStart={() => navigation.navigate('WeeklyReview')} />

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
        initial={editingTask ? undefined : captureDraft}
        onClose={() => {
          setComposerOpen(false);
          setEditingTask(null);
          setCaptureDraft(undefined);
        }}
        defaultDueToday={!editingTask}
      />

      <HabitComposer visible={habitComposerOpen} onClose={() => setHabitComposerOpen(false)} />

      <HabitSkipSheet
        habit={skipHabit}
        date={today}
        onClose={() => {
          preserveScroll();
          setSkipHabit(null);
        }}
      />

      <RoutineSwapSheet
        routine={swapRoutine}
        routines={routines}
        onClose={() => setSwapRoutine(null)}
        onPick={(r) => swapRoutine && onSwapRoutine(swapRoutine, r)}
        onSkipToday={onSkipRoutineToday}
      />

      <TaskSkipSheet task={skipOccurrence} onClose={() => setSkipOccurrence(null)} />

      {/* Non-swipe path to skip / reschedule / edit / delete — swipe gestures are
          unusable with a mouse, and the dashboard is web-first. */}
      <TaskActionsSheet
        item={actionTask}
        onClose={() => setActionTask(null)}
        onOpen={(item) => !('task' in item) && openTask(item)}
        onEdit={(item) => !('task' in item) && openComposer(item)}
        onDelete={(item) => !('task' in item) && confirmDeleteTask(item)}
        onReschedule={(item) => !('task' in item) && setRescheduleTask(item)}
        onSkip={(item) => !('task' in item) && onSkipTask(item)}
        onPlanToday={(item) => {
          if ('task' in item) return;
          const planned = isPlannedOn(item, today);
          void changeTasksWithUndo(
            [item.id],
            planned ? `Took “${item.title}” off today` : `Planned “${item.title}” for today`,
            () => planTasksFor([item.id], planned ? undefined : today),
          );
        }}
        onSomeday={(item) => {
          if ('task' in item) return;
          const parked = !!item.someday;
          void changeTasksWithUndo(
            [item.id],
            parked ? `Brought back “${item.title}”` : `Moved “${item.title}” to Someday`,
            () => setTasksSomeday([item.id], !parked),
          );
        }}
      />
      <PlanDaySheet visible={planOpen} onClose={() => setPlanOpen(false)} />
      <RescheduleSheet
        task={rescheduleTask}
        onClose={() => setRescheduleTask(null)}
        onPick={onPickReschedule}
      />
    </View>
  );
}

/** Today's due + overdue tasks. Long lists collapse to a "see more" toggle that
 *  expands *here* — nothing on today's screen is reachable only via the Tasks
 *  tab. */
function TasksBlock({
  loaded,
  tasks,
  onAdd,
  onToggle,
  onOpen,
  onEdit,
  onSkip,
  onMore,
  onDelete,
  onViewAll,
  onPlan,
}: {
  /** False while the store is still restoring — see the render below. */
  loaded: boolean;
  tasks: TaskType[];
  onAdd: () => void;
  onToggle: (task: TaskType) => void;
  onOpen: (task: TaskType) => void;
  onEdit: (task: TaskType) => void;
  /** Recurring tasks only: roll this occurrence forward without completing it. */
  onSkip: (task: TaskType) => void;
  /** Opens the row's actions menu — the non-swipe path to skip/reschedule/edit. */
  onMore: (task: TaskType) => void;
  onDelete: (task: TaskType) => void;
  onViewAll: () => void;
  /** Opens "Plan today": choosing the day apart from what's due (0065). */
  onPlan: () => void;
}) {
  const theme = useTheme();
  const { isCompleting, complete } = useCompletionGrace();
  const [expanded, setExpanded] = useState(false);
  const today = todayISO();
  // Overdue first, then time order, handled last — matching Up next. "Handled"
  // covers skipped as well as done: a task you have set aside for today is
  // settled, and leaving it inline among the open ones keeps asking a question
  // you have already answered.
  const ordered = useMemo(
    () =>
      tasks
        // Today's card shows each row as its occurrence reads — an overdue
        // one's own override, not today's.
        .map((t) => taskAsOn(t, today))
        .sort((a, b) => compareTasksForDay(a, b, (t) => isTaskHandledOn(t, today), today)),
    [tasks, today],
  );
  const shown = expanded ? ordered : ordered.slice(0, MAX_INLINE_TASKS);
  const overflow = ordered.length - Math.min(ordered.length, MAX_INLINE_TASKS);
  // Phrased as "N of M done" to match the habits and routines sections — the
  // three read as one row of progress, rather than one counting up and the
  // others counting down.
  //
  // Skipped tasks leave both halves of the count, the same rule habits follow:
  // setting something aside is not falling behind, and counting it against you
  // is what makes a skip feel like a failure rather than a decision.
  const doneCount = tasks.filter((t) => isCompletedToday(t)).length;
  const skippedCount = tasks.filter((t) => isTaskSetAsideOn(t, today)).length;
  const countable = tasks.length - skippedCount;

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Today's tasks"
        caption={
          tasks.length > 0
            ? `${doneCount} of ${countable} done${skippedCount > 0 ? ` · ${skippedCount} skipped` : ''}`
            : undefined
        }
        onAdd={onAdd}
        addLabel="Add a task"
        actionLabel="All"
        onAction={onViewAll}
      />
      <Card padding={spacing.xs} style={styles.listCard}>
        {/* "A clear, open day" is a lovely thing to read and a terrible thing to
            read while your tasks are still loading. Hold the line until the
            store has answered. */}
        {!loaded ? (
          <View style={styles.emptyInline}>
            <Skeleton width="60%" height={14} />
          </View>
        ) : tasks.length === 0 ? (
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
                  // Only a set-aside row is rendered as an occurrence: it makes
                  // the row say "Skipped", and it swaps the due-date chip —
                  // which by now reads "Tomorrow", the *next* one — for the day
                  // the decision actually belongs to.
                  occurrenceDate={setAsideEntryOn(task, today)?.date}
                  occurrenceLog={setAsideEntryOn(task, today)}
                  // Un-ticking has no check to play, so no grace to wait out.
                  onToggle={() =>
                    isCompletedToday(task)
                      ? onToggle(task)
                      : complete(task.id, () => onToggle(task))
                  }
                  pendingComplete={isCompleting(task.id)}
                  onPress={() => onOpen(task)}
                  onEdit={() => onEdit(task)}
                  onSkip={isRecurring(task.recurrence) ? () => onSkip(task) : undefined}
                  onMore={() => onMore(task)}
                  onDelete={() => onDelete(task)}
                />
              </View>
            ))}
            {overflow > 0 && (
              <Pressable
                onPress={() => setExpanded((v) => !v)}
                accessibilityRole="button"
                accessibilityLabel={
                  expanded ? 'Show fewer tasks' : `See ${overflow} more tasks here`
                }
                style={({ pressed }) => [
                  styles.overflowRow,
                  pressed && { opacity: theme.interaction.pressedOpacity },
                ]}
              >
                <Text variant="caption" color="accentDeep">
                  {expanded ? 'Show less' : `See ${overflow} more`}
                </Text>
              </Pressable>
            )}
          </>
        )}
        {loaded && (
          <Pressable
            onPress={onPlan}
            accessibilityRole="button"
            accessibilityLabel="Plan today"
            accessibilityHint="Choose what you're doing today from what's waiting"
            style={({ pressed }) => [
              styles.overflowRow,
              pressed && { opacity: theme.interaction.pressedOpacity },
            ]}
          >
            <Text variant="caption" color="accentDeep">
              Plan today
            </Text>
          </Pressable>
        )}
      </Card>
    </View>
  );
}

/** Today's routines, with a per-row escape hatch for a rough day. Mirrors the
 *  task/habit cards: same header shape, same row rhythm, same "see more". */
function RoutinesBlock({
  routines,
  allRoutines,
  onAdd,
  onOpen,
  onSwap,
  onViewAll,
}: {
  routines: Routine[];
  /** Every routine, needed to resolve which one replaced (or stood in for)
   *  which — a swap points at a routine that may not be on today's list. */
  allRoutines: Routine[];
  onAdd: () => void;
  onOpen: (routineId: string) => void;
  /** Opens the "run something else / skip" sheet for this routine. */
  onSwap: (routine: Routine) => void;
  onViewAll: () => void;
}) {
  const theme = useTheme();
  const today = todayISO();
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? routines : routines.slice(0, MAX_INLINE_ROUTINES);
  const overflow = routines.length - Math.min(routines.length, MAX_INLINE_ROUTINES);
  const days = routines.map((r) => routineDayState(r, allRoutines, today));
  // A routine set aside — skipped, swapped or stopped early — leaves both
  // halves of the count and is named, the way habits count a skip. It used to
  // count as "done", so swapping the morning for its Plan B read as one routine
  // finished.
  const caption = routineTallyCaption(tallyRoutineDays(days));

  if (routines.length === 0) return null;

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Today's routines"
        caption={caption}
        onAdd={onAdd}
        addLabel="Add a routine"
        actionLabel="All"
        onAction={onViewAll}
      />
      <Card padding={spacing.xs} style={styles.listCard}>
        {shown.map((routine, i) => {
          const day = days[routines.indexOf(routine)]!;
          const skipped = day.status === 'skipped';
          const replacedBy = day.status === 'replaced';
          const stopped = day.status === 'stopped';
          const complete = day.status === 'done';
          const minutes = routineTotalMinutes(routine);
          const startedTime = startedTimeToday(routine);
          const clock = startedTime ? formatTimeLabel(startedTime) : null;
          // A replaced routine says what took its place, and a stand-in says
          // what it took over and when it began. Both stay on the list: the
          // day's picture is the decision, not just the outcome.
          const meta = replacedBy
            ? `${day.replacedBy?.name ?? 'Another routine'} instead`
            : skipped
              ? 'Skipped today'
              : stopped
                ? `Stopped at ${day.handled} of ${day.total}`
                : complete
                  ? `Done${clock ? ` · started ${clock}` : ''}`
                  : [
                      day.standingInFor ? `Instead of ${day.standingInFor.name}` : null,
                      clock ? `started ${clock}` : null,
                      `${day.handled}/${day.total} steps${minutes > 0 ? ` · ${minutes} min` : ''}`,
                    ]
                      .filter(Boolean)
                      .join(' · ');
          return (
            <View key={routine.id}>
              {i > 0 && <Divider />}
              <View style={styles.habitRow}>
                <Pressable
                  onPress={() => onOpen(routine.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Start ${routine.name}`}
                  style={({ pressed }) => [
                    styles.routineIcon,
                    {
                      backgroundColor: day.settled
                        ? theme.colors.backgroundDim
                        : theme.colors.accentSoft,
                    },
                    pressed && { opacity: theme.interaction.pressedOpacity },
                  ]}
                >
                  <Ionicons
                    name={
                      complete
                        ? 'checkmark'
                        : replacedBy
                          ? 'swap-horizontal'
                          : skipped
                            ? 'play-skip-forward-outline'
                            : stopped
                              ? 'stop-circle-outline'
                              : 'play'
                    }
                    size={14}
                    color={day.settled ? theme.colors.textMuted : theme.colors.accentDeep}
                  />
                </Pressable>
                <Pressable
                  style={styles.habitMain}
                  onPress={() => onOpen(routine.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${routine.name}`}
                >
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {routine.name}
                  </Text>
                  <Text variant="caption" color="textMuted" numberOfLines={1}>
                    {meta}
                  </Text>
                </Pressable>
                {!day.settled && (
                  <Pressable
                    onPress={() => onSwap(routine)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Run something else instead of ${routine.name}`}
                    style={({ pressed }) => [
                      styles.habitSkip,
                      pressed && { opacity: theme.interaction.pressedOpacity },
                    ]}
                  >
                    <Ionicons name="swap-horizontal" size={16} color={theme.colors.textFaint} />
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}
        {overflow > 0 && (
          <Pressable
            onPress={() => setExpanded((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={
              expanded ? 'Show fewer routines' : `See ${overflow} more routines here`
            }
            style={({ pressed }) => [
              styles.overflowRow,
              pressed && { opacity: theme.interaction.pressedOpacity },
            ]}
          >
            <Text variant="caption" color="accentDeep">
              {expanded ? 'Show less' : `See ${overflow} more`}
            </Text>
          </Pressable>
        )}
      </Card>
    </View>
  );
}

/** How many habit rows the dashboard shows before collapsing the rest behind a
 *  "see more" toggle — same ceiling as tasks so the two cards read alike. */
const MAX_INLINE_HABITS = 6;

/** Same ceiling for routines, so all three rhythm cards behave identically. */
const MAX_INLINE_ROUTINES = 6;

/** Today's due habits rendered task-style: a stepper + name + meta per row,
 *  mirroring TasksBlock so both rhythm cards share a look and behaviour. */
function HabitsBlock({
  habits,
  linger,
  preserveScroll,
  onAdd,
  onIncrement,
  onDecrement,
  onClearSkip,
  onSkip,
  onPressHabit,
  onViewAll,
}: {
  habits: Habit[];
  /** Ids held in place for a beat after they were logged — see `useLinger`. */
  linger: ReadonlySet<string>;
  /** Keeps the page anchored when the held row finally sinks. */
  preserveScroll: () => void;
  onAdd: () => void;
  onIncrement: (id: string) => void;
  onDecrement: (id: string) => void;
  onClearSkip: (id: string) => void;
  /** Opens the skip sheet for today's occurrence of this habit. */
  onSkip: (habit: Habit) => void;
  onPressHabit: (habit: Habit) => void;
  onViewAll: () => void;
}) {
  const theme = useTheme();
  const streakOf = useGraceStreak();
  const today = todayISO();
  const [expanded, setExpanded] = useState(false);
  // Open first (earliest scheduled time first), then everything settled —
  // completed *and* skipped — at the bottom. Same rule as the Habits tab.
  // `linger` holds a just-logged habit in its open slot for a beat, so the
  // stepper's check has somewhere to land instead of the row sinking to the
  // bottom on the same frame as the tap. Up next and the Habits tab both do
  // this; without it, completing a habit here read as the row escaping.
  // The same call the Habits tab makes, so the two can't disagree about today.
  const day = habitsForDay(habits, today);
  const due = [...day.due].sort((a, b) => compareHabitsForDay(a, b, today, linger));
  const shown = expanded ? due : due.slice(0, MAX_INLINE_HABITS);
  const overflow = due.length - Math.min(due.length, MAX_INLINE_HABITS);
  // Named alongside the count rather than folded into it — the same phrasing
  // the tasks card uses. A skip leaves both halves of "N of M", so without
  // saying so the total quietly shrinks and the day looks smaller than it was.
  const { done, of: countable, skipped } = dayCount(day);

  // The row moves when the hold expires, not when it was tapped — so it is the
  // reorder that gets animated, rather than an already-settled list.
  useEffect(() => {
    if (linger.size === 0) return;
    return () => {
      animateLayout();
      preserveScroll();
    };
  }, [linger, preserveScroll]);

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Today's habits"
        caption={
          due.length > 0
            ? `${done} of ${countable} done${skipped > 0 ? ` · ${skipped} skipped` : ''}`
            : undefined
        }
        onAdd={onAdd}
        addLabel="Add a habit"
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
              // A span habit's count is across its span, and says which.
              const span = isSpanCadence(habit.cadence) ? ` ${spanWord(habit)}` : '';
              const base =
                target > 1 || span
                  ? `${logged}/${target}${habit.unit ? ` ${habit.unit}` : ''}${span}`
                  : cadenceLabel(habit);
              // Show the slot the habit sits in, so the ordering reads as
              // deliberate rather than arbitrary. `formatTimeLabel` renders
              // "Morning" for a day part and "6:40 AM" for a clock time.
              const meta = habit.reminderTime
                ? `${formatTimeLabel(habit.reminderTime)} · ${base}`
                : base;
              return (
                <View key={habit.id}>
                  {i > 0 && <Divider />}
                  <View style={styles.habitRow}>
                    <HabitStepper
                      habit={habit}
                      date={today}
                      // Matches Checkbox's default size, which is what TaskRow
                      // renders — habit and task rows must line up pixel-wise.
                      size={26}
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
                      <View style={styles.habitMeta}>
                        {/* The flame carries the word: `12` beside it reads as
                            a streak without spending the row on "12-day
                            streak", and matches the habit cards. */}
                        {streak > 0 && (
                          <>
                            <Ionicons
                              name="flame-outline"
                              size={12}
                              color={theme.colors.textMuted}
                            />
                            <Text variant="caption" color="textMuted">
                              {streak} ·
                            </Text>
                          </>
                        )}
                        <Text variant="caption" color="textMuted" numberOfLines={1}>
                          {meta}
                        </Text>
                      </View>
                    </Pressable>
                    {!skipOn(habit, today) && !isPeriodComplete(habit, today) && (
                      <View style={styles.habitSkip}>
                        <SkipButton
                          onSkip={() => onSkip(habit)}
                          label={`Skip ${habit.name} today`}
                          size={28}
                          defer={false}
                        />
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
            {overflow > 0 && (
              <Pressable
                onPress={() => setExpanded((v) => !v)}
                accessibilityRole="button"
                accessibilityLabel={
                  expanded ? 'Show fewer habits' : `See ${overflow} more habits here`
                }
                style={({ pressed }) => [
                  styles.overflowRow,
                  pressed && { opacity: theme.interaction.pressedOpacity },
                ]}
              >
                <Text variant="caption" color="accentDeep">
                  {expanded ? 'Show less' : `See ${overflow} more`}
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
  capture: { marginBottom: spacing.lg, maxWidth: 720 },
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
  // Kept in lockstep with TaskRow's `row` (gap 14 / 12 / 8) so the two cards'
  // rows share a rhythm and their controls sit on the same left edge.
  habitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['md+'],
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  habitMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing['2xs'] },
  habitMain: { flex: 1, gap: spacing.xs },
  habitSkip: { padding: spacing.xs },
  // Same 26px footprint as the task checkbox / habit stepper, so all three
  // cards' leading controls share one left edge.
  routineIcon: {
    width: 26,
    height: 26,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overflowRow: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
  },
});
