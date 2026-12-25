import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Pressable } from '@/components/Pressable';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { SyncIndicator } from '@/components/SyncIndicator';
import { Text } from '@/components/Text';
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
  MorningArtifacts,
  type QuickActionGroup,
  QuickActionsCard,
  RoutineSwapSheet,
  TaskComposer,
  TodayAgenda,
  TWO_COLUMN_MIN_WIDTH,
} from '@/features';
import { changeTasksWithUndo } from '@/features/tasks/taskUndo';
import { WeeklyReviewCard } from '@/features/tasks/WeeklyReviewCard';
import { useDailyOverview } from '@/hooks/useDailyOverview';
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
import { selectActiveRoutines, useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useTimeOfDay, useToday } from '@/store/todayStore';
import { DAY_UNDO_ICON, useUndoStore } from '@/store/undoStore';
import { logTap } from '@/store/usageLog';
import type { Habit, Routine, Task as TaskType } from '@/types';
import { animateLayout, formatLongDate, greeting, isPeriodComplete } from '@/utils';

type Nav = NativeStackNavigationProp<AppStackParamList>;

/** Column count from the *measured* content width (not the window: the
 *  dashboard sits beside a 240px sidebar on web, and `Screen` caps its content
 *  at 960px minus 64px padding ≈ 896px, so three columns must fit within that
 *  ceiling). */
function columnsForWidth(width: number): 1 | 2 | 3 {
  // Capped at two columns: three read too squashed beside the sidebar. Two
  // only once both fit at their minimum: the old 620px cut-off left the main
  // column 140–180px beside the agenda rail, and its cards spilled into it.
  if (width >= TWO_COLUMN_MIN_WIDTH) return 2;
  return 1;
}

export function DashboardScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const { isDesktop } = useResponsive();
  // Logging or skipping a habit takes its row out of Up next; keep the page
  // where it was.
  const { preserveScroll, anchorProps } = useScrollAnchor();

  const [composerOpen, setComposerOpen] = useState(false);
  const [skipHabit, setSkipHabit] = useState<Habit | null>(null);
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
  const tasks = useTasksStore((s) => s.tasks);
  const toggleTask = useTasksStore((s) => s.toggle);
  const pushUndo = useUndoStore((s) => s.push);
  const tasksLoaded = useTasksStore((s) => s.loaded);
  const habits = useHabitsStore((s) => s.habits);
  const habitsLoaded = useHabitsStore((s) => s.loaded);
  const incrementHabit = useHabitsStore((s) => s.increment);
  const decrementHabit = useHabitsStore((s) => s.decrement);
  const clearHabitSkip = useHabitsStore((s) => s.clearSkip);
  const routines = useRoutinesStore(selectActiveRoutines);
  const routinesLoaded = useRoutinesStore((s) => s.loaded);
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
  // entry, not a page of gratitude. The writing practices never appear as
  // something outstanding on the timeline.
  const morningDone = useDailyStateStore(selectStateFor(today, 'morning'));
  const reflectionDone = useDailyStateStore(selectStateFor(today, 'evening'));
  const morningSkipped = useRitualSkipStore(selectRitualSkipped('morning', today));
  const eveningSkipped = useRitualSkipStore(selectRitualSkipped('evening', today));
  const closeDay = useAppDayStore((s) => s.closeDay);
  const skipRitual = useRitualSkipStore((s) => s.skip);
  const unskipRitual = useRitualSkipStore((s) => s.unskip);
  const { linger: lingeringHabits, hold: holdHabit } = useLinger();

  // The row leaves when the hold expires, not when it was tapped, so that is
  // the moment to animate.
  useEffect(() => {
    if (lingeringHabits.size === 0) return;
    return () => {
      animateLayout();
      preserveScroll();
    };
  }, [lingeringHabits, preserveScroll]);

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

  // Stable handlers
  const openComposer = useCallback(() => setComposerOpen(true), []);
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
   * separate mood check-in instead: different questions, a different table,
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
  const onOpenHabit = useCallback(
    (habit: Habit) => navigation.navigate('HabitDetail', { habitId: habit.id }),
    [navigation],
  );
  // A ticked row leaves the list, so this is the only way back to it from here.
  const onCompleteTask = useCallback(
    (task: TaskType) =>
      void changeTasksWithUndo([task.id], `Done “${task.title}”`, () => toggleTask(task.id)),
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
      // Finished, its row leaves too; until then the ring takes a tick back.
      const habit = useHabitsStore.getState().habits.find((h) => h.id === id);
      if (habit && isPeriodComplete(habit, today)) {
        pushUndo(`Done “${habit.name}”`, () => void decrementHabit(id), undefined, DAY_UNDO_ICON);
      }
    },
    [incrementHabit, decrementHabit, holdHabit, preserveScroll, pushUndo, today],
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

  // Quick actions (shared by the desktop rail card and the mobile FAB)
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
            onPress: openComposer,
          },
          {
            id: 'habit',
            icon: 'repeat-outline',
            label: 'Add habit',
            onPress: openHabitComposer,
          },
          {
            id: 'routine',
            icon: 'time-outline',
            label: 'Add routine',
            onPress: onOpenRoutineBuilder,
          },
        ],
      },
      {
        id: 'record',
        label: 'Record',
        actions: [
          // One door, resolved against the clock: the morning check-in, the
          // midday one, the evening one. There used to be two buttons here,
          // "Check in" and "Log mood", which asked the same three questions on
          // the same scales and differed only in which table they wrote to.
          // That is an implementation detail, and it has no business being a
          // choice the user has to make at 7am.
          {
            id: 'checkin',
            icon: 'pulse-outline',
            label: 'Check in',
            onPress: onOpenSlotCheckIn,
          },
          // Named for the act, not the hour. "Morning" means nothing at 3pm,
          // and writing a gratitude at 3pm is exactly the case these exist for.
          {
            id: 'gratitude',
            icon: 'partly-sunny-outline',
            label: 'Gratitude',
            onPress: onOpenMorning,
          },
          {
            id: 'reflect',
            icon: 'moon-outline',
            label: 'Reflect',
            onPress: onOpenReflection,
          },
        ],
      },
    ],
    [
      openComposer,
      openHabitComposer,
      onOpenRoutineBuilder,
      onOpenSlotCheckIn,
      onOpenMorning,
      onOpenReflection,
    ],
  );

  // Blocks: every card defined exactly once, keyed by a stable id
  const agendaNode = (
    <TodayAgenda
      items={agenda}
      loaded={tasksLoaded && habitsLoaded && routinesLoaded}
      today={today}
      onOpenRoutine={onOpenRoutinePlayer}
      onSwapRoutine={setSwapRoutine}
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
          caption={agenda.length > 0 ? 'Overdue first, then by time' : undefined}
        />
        {agendaNode}
      </View>
    ),

    // The morning's intention, gratitudes and affirmation stay pinned all day
    // once they're written. Renders nothing before the ritual is done.
    morning: <MorningArtifacts onWrite={onOpenMorning} />,

    // The evening's optional half. Renders only in the evening, and only until
    // something is written: the check-in is what the day actually needs, and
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

  // Column plans: morning artifacts → Today at a glance → quick actions in the
  //    main column, with Up Next in a wide right rail. Mood lives inside quick
  //    actions only. See DashboardColumns for how these collapse to one stack.
  //
  //    Up Next is the only list here. Tasks, habits and routines each had a card
  //    of their own below it, which showed every open item twice; what is
  //    already done or skipped is on their tabs.
  //
  //    The morning's artifacts lead on every layout. The intention you set this
  //    morning is the one thing on this screen you wrote to be *re-read*: it
  //    only works as a reminder if it is the first thing you meet when you open
  //    the app, and it renders nothing at all until the ritual is done, so on a
  //    morning before the ritual the agenda still leads.
  //
  //    Up Next follows it on mobile: it answers "what do I do now", which is
  //    the question the screen exists to answer, and it previously lived only
  //    behind a header icon, off-screen and undiscovered. Quick actions stay
  //    high because capture has to be fast; there is no FAB on this
  //    layout.
  const left = ['morning', 'reflection', 'stats', 'quickActions'];
  const center: string[] = [];
  const right = ['agenda'];
  const mobileOrder = ['morning', 'reflection', 'agenda', 'quickActions', 'stats'];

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
            <Text variant="title" heading={1}>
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
            {/* In the corner, where Tasks, Habits and Routines have theirs. On a
                phone the Add task under Quick actions is two screens down. */}
            <Pressable
              onPress={openComposer}
              accessibilityRole="button"
              accessibilityLabel="Add task"
              style={[styles.addBtn, { backgroundColor: theme.colors.primary }]}
            >
              <Ionicons name="add" size={24} color={theme.colors.onPrimary} />
            </Pressable>
          </View>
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

      <TaskComposer visible={composerOpen} onClose={() => setComposerOpen(false)} defaultDueToday />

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
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] },
  addBtn: {
    width: 46,
    height: 46,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: { gap: spacing.md },
});
