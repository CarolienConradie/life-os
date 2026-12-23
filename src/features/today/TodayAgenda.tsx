import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Checkbox } from '@/components/Checkbox';
import { Pressable } from '@/components/Pressable';
import { Skeleton } from '@/components/Skeleton';
import { SkipButton } from '@/components/SkipButton';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useCompletionGrace } from '@/hooks/useCompletionGrace';
import { useNow } from '@/hooks/useNow';
import { useTaskLists } from '@/hooks/useTaskLists';
import { useTheme } from '@/hooks/useTheme';
import { routineTotalMinutes } from '@/store/routinesStore';
import type { Habit, Routine, Task } from '@/types';
import {
  dayAmount,
  formatTimeLabel,
  isMeasured,
  isSpanCadence,
  periodCompletions,
  planLine,
  progressLabel,
  routineDayState,
  spanWord,
} from '@/utils';

import { HabitStepper } from '../habits/HabitStepper';
import type { AgendaItem } from './agenda';

interface TodayAgendaProps {
  items: AgendaItem[];
  /** False while the day's items are still being read, see the render below. */
  loaded: boolean;
  today: string;
  onOpenRoutine: (id: string) => void;
  /** Opens the "run something else / skip" sheet for this routine. */
  onSwapRoutine: (routine: Routine) => void;
  onOpenTask: (task: Task) => void;
  onToggleTask: (task: Task) => void;
  onOpenHabit: (habit: Habit) => void;
  onIncrementHabit: (id: string) => void;
  onDecrementHabit: (id: string) => void;
  onClearHabitSkip: (id: string) => void;
  onSkipHabit: (habit: Habit) => void;
  onOpenMorning: () => void;
  onOpenReflection: () => void;
  onSkipMorning: () => void;
  onSkipReflection: () => void;
}

/**
 * The Today "Up next" agenda: one time-ordered queue merging routines, tasks,
 * habits and rituals. Each row keeps its native control: a routine opens, a
 * task checks off, a habit uses the shared stepper, so the surface reads as one
 * timeline rather than four stacked lists.
 */
export function TodayAgenda({
  items,
  loaded,
  today,
  onOpenRoutine,
  onSwapRoutine,
  onOpenTask,
  onToggleTask,
  onOpenHabit,
  onIncrementHabit,
  onDecrementHabit,
  onClearHabitSkip,
  onSkipHabit,
  onOpenMorning,
  onOpenReflection,
  onSkipMorning,
  onSkipReflection,
}: TodayAgendaProps) {
  const theme = useTheme();

  // "You're all caught up" is a promise about the day, so it waits until the
  // day has been read.
  if (items.length === 0 && !loaded) {
    return (
      <Card padding={spacing.lg}>
        <Skeleton width="60%" height={14} />
      </Card>
    );
  }

  if (items.length === 0) {
    return (
      <Card padding={spacing.lg}>
        <View style={styles.empty}>
          <View style={[styles.emptyIcon, { backgroundColor: theme.colors.successSoft }]}>
            <Ionicons name="checkmark" size={18} color={theme.colors.success} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">You're all caught up</Text>
            <Text variant="caption" color="textMuted">
              Nothing left for today.
            </Text>
          </View>
        </View>
      </Card>
    );
  }

  return (
    <Card padding={spacing.xs}>
      {items.map((item, i) => (
        <View key={item.key}>
          {i > 0 && <View style={[styles.divider, { backgroundColor: theme.colors.borderSoft }]} />}
          <AgendaRow
            item={item}
            today={today}
            onOpenRoutine={onOpenRoutine}
            onSwapRoutine={onSwapRoutine}
            onOpenTask={onOpenTask}
            onToggleTask={onToggleTask}
            onOpenHabit={onOpenHabit}
            onIncrementHabit={onIncrementHabit}
            onDecrementHabit={onDecrementHabit}
            onClearHabitSkip={onClearHabitSkip}
            onSkipHabit={onSkipHabit}
            onOpenMorning={onOpenMorning}
            onOpenReflection={onOpenReflection}
            onSkipMorning={onSkipMorning}
            onSkipReflection={onSkipReflection}
          />
        </View>
      ))}
    </Card>
  );
}

function AgendaRow({
  item,
  today,
  onOpenRoutine,
  onSwapRoutine,
  onOpenTask,
  onToggleTask,
  onOpenHabit,
  onIncrementHabit,
  onDecrementHabit,
  onClearHabitSkip,
  onSkipHabit,
  onOpenMorning,
  onOpenReflection,
  onSkipMorning,
  onSkipReflection,
}: { item: AgendaItem; today: string } & Omit<TodayAgendaProps, 'items' | 'loaded' | 'today'>) {
  const theme = useTheme();
  const { isCompleting, complete } = useCompletionGrace();
  const lists = useTaskLists();

  /** `defer` false for skips that only open a confirmation sheet, see
   *  `SkipButton`. */
  const skipButton = (onPress: () => void, label: string, defer = true) => (
    <View style={styles.skipBtn}>
      <SkipButton onSkip={onPress} label={label} size={28} defer={defer} />
    </View>
  );

  // Sized off the caption it holds, so "anytime" and "7:00 AM" stay on one line
  // when the type is larger (the e-ink preview): a fixed 52 wrapped them.
  const gutter = (
    <View style={{ width: theme.typography.caption.fontSize * GUTTER_EMS }}>
      {item.time ? (
        <Text variant="caption" color="textMuted" style={styles.time}>
          {formatTimeLabel(item.time)}
        </Text>
      ) : (
        <Text variant="caption" color="textMuted" style={styles.time}>
          anytime
        </Text>
      )}
    </View>
  );

  if (item.kind === 'morning' || item.kind === 'evening') {
    const morning = item.kind === 'morning';
    const tone = morning ? theme.colors.accent : theme.colors.warning;
    return (
      <Pressable
        holdsControls
        onPress={morning ? onOpenMorning : onOpenReflection}
        style={({ pressed }) => [
          styles.row,
          pressed && { opacity: theme.interaction.pressedOpacity },
        ]}
        accessibilityRole="button"
        accessibilityLabel={morning ? 'Start your morning' : 'Close your day'}
      >
        {gutter}
        <View style={[styles.badge, { backgroundColor: tone + '22' }]}>
          <Ionicons
            name={morning ? 'partly-sunny-outline' : 'moon-outline'}
            size={17}
            color={tone}
          />
        </View>
        <View style={styles.body}>
          {/* The check-in, not the writing. Gratitude and the evening
              reflection are optional practices reached from the quick actions;
              nothing on this timeline asks for them. */}
          <Text variant="bodyStrong">{morning ? 'Morning check-in' : 'Evening check-in'}</Text>
          <Text variant="caption" color="textMuted">
            {morning ? 'Mood, energy, sleep · 30 seconds' : 'How today landed · a minute'}
          </Text>
        </View>
        {skipButton(
          morning ? onSkipMorning : onSkipReflection,
          morning ? 'Skip morning today' : 'Skip reflection today',
        )}
        <Ionicons name="chevron-forward" size={18} color={theme.colors.textFaint} />
      </Pressable>
    );
  }

  if (item.kind === 'routine') {
    const { routine } = item;
    // Counted against the steps it has now, so ids left over from an edited
    // step can't read "7/6".
    const { handled: done, total, status } = routineDayState(routine, [routine], today);
    const minutes = routineTotalMinutes(routine);
    return (
      <Pressable
        holdsControls
        onPress={() => onOpenRoutine(routine.id)}
        style={({ pressed }) => [
          styles.row,
          pressed && { opacity: theme.interaction.pressedOpacity },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${routine.name}, ${done} of ${total} steps`}
      >
        {gutter}
        <View style={[styles.badge, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="time-outline" size={17} color={theme.colors.accentDeep} />
        </View>
        <View style={styles.body}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {routine.name}
          </Text>
          {status === 'notStarted' ? (
            <RoutinePlanCaption
              routine={routine}
              fallback={`${total} steps${minutes > 0 ? ` · ~${minutes} min` : ''}`}
            />
          ) : (
            <Text variant="caption" color="textMuted">
              {done}/{total} steps{minutes > 0 ? ` · ~${minutes} min` : ''}
            </Text>
          )}
        </View>
        <Pressable
          onPress={() => onSwapRoutine(routine)}
          accessibilityRole="button"
          accessibilityLabel={`Run something else instead of ${routine.name}`}
          style={({ pressed }) => [
            styles.swapBtn,
            pressed && { opacity: theme.interaction.pressedOpacity },
          ]}
        >
          <Ionicons name="swap-horizontal" size={16} color={theme.colors.textMuted} />
        </Pressable>
        <Ionicons name="chevron-forward" size={18} color={theme.colors.textFaint} />
      </Pressable>
    );
  }

  if (item.kind === 'task') {
    const { task } = item;
    // Its list by its own name, as the Tasks tab shows it: this read "Task"
    // for every custom one.
    const category = lists.find((l) => l.id === task.category);
    const overdue = !!task.dueDate && task.dueDate < today;
    return (
      <Pressable
        holdsControls
        onPress={() => onOpenTask(task)}
        style={({ pressed }) => [
          styles.row,
          pressed && { opacity: theme.interaction.pressedOpacity },
        ]}
        accessibilityRole="button"
        accessibilityLabel={task.title}
      >
        {gutter}
        <Checkbox
          checked={isCompleting(task.id)}
          onToggle={() => complete(task.id, () => onToggleTask(task))}
          color={category?.color ?? theme.colors.accent}
          size={32}
          accessibilityLabel={`Complete ${task.title}`}
        />
        <View style={styles.body}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {task.title}
          </Text>
          <Text variant="caption" color={overdue ? 'danger' : 'textMuted'}>
            {overdue ? 'Overdue' : (category?.label ?? 'Task')}
            {task.priority === 'high' ? ' · High' : ''}
          </Text>
        </View>
      </Pressable>
    );
  }

  // habit
  const { habit } = item;
  const target = Math.max(1, habit.targetPerPeriod);
  const done = periodCompletions(habit, today);
  const unit = habit.unit ? ` ${habit.unit}` : '';
  return (
    <Pressable
      holdsControls
      onPress={() => onOpenHabit(habit)}
      style={({ pressed }) => [
        styles.row,
        pressed && { opacity: theme.interaction.pressedOpacity },
      ]}
      accessibilityRole="button"
      accessibilityLabel={habit.name}
    >
      {gutter}
      <HabitStepper
        habit={habit}
        date={today}
        size={32}
        // Same completion grace tasks get: the tick that finishes a habit holds
        // the checked state for a beat so the check animates, instead of the row
        // vanishing the instant the store updates. A partial tick on a
        // multi-target habit doesn't complete it, so it needs no grace.
        pendingComplete={isCompleting(habit.id)}
        onIncrement={() =>
          done + 1 >= target
            ? complete(habit.id, () => onIncrementHabit(habit.id))
            : onIncrementHabit(habit.id)
        }
        onDecrement={() => onDecrementHabit(habit.id)}
        onClearSkip={() => onClearHabitSkip(habit.id)}
      />
      <View style={styles.body}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {habit.name}
        </Text>
        <Text variant="caption" color="textMuted">
          {isMeasured(habit)
            ? `${progressLabel(dayAmount(habit, today), habit.measure)} today`
            : isSpanCadence(habit.cadence)
              ? `${done}/${target}${unit} ${spanWord(habit)}`
              : target > 1
                ? `${done}/${target}${unit} today`
                : 'Tap the ring to complete'}
        </Text>
      </View>
      {skipButton(() => onSkipHabit(habit), `Skip ${habit.name} today`, false)}
    </Pressable>
  );
}

/** Time-gutter width in caption font sizes: 52pt at the standard 13pt caption. */
const GUTTER_EMS = 4;

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: spacing.sm },
  time: { fontVariant: ['tabular-nums'] },
  badge: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: spacing['2xs'] },
  skipBtn: { padding: spacing.xs },
  // As big as the skip button and its padding on the other rows.
  swapBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  empty: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  emptyIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

/**
 * A routine not yet started, once its planned start has passed: when starting
 * now would finish, and against its done-by: the same sentence the player
 * says. Before that, its length; the gutter already says when.
 */
function RoutinePlanCaption({ routine, fallback }: { routine: Routine; fallback: string }) {
  const now = useNow(60_000);
  const line = planLine(routine, now);
  return (
    <Text variant="caption" color="textMuted" numberOfLines={2}>
      {line?.startsWith('Starting now') ? line : fallback}
    </Text>
  );
}
