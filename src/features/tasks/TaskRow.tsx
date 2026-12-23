import Ionicons from '@expo/vector-icons/Ionicons';
import React, { memo, useRef, useState } from 'react';
import {
  Animated,
  type GestureResponderEvent,
  Platform,
  type PressableStateCallbackType,
  StyleSheet,
  View,
} from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';

import { Checkbox } from '@/components/Checkbox';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { PRIORITY_BY_ID, repeatLabel } from '@/constants/tasks';
import { radius, spacing } from '@/constants/theme';
import { useTaskLists } from '@/hooks/useTaskLists';
import { useTheme } from '@/hooks/useTheme';
import { isCompletedToday } from '@/store/tasksStore';
import { useToday } from '@/store/todayStore';
import type { ISODateString, Task, TaskLogEntry } from '@/types';
import {
  dayInWords,
  formatDuration,
  formatTimeLabel,
  hasLiveReminder,
  isPast,
  isToday,
  localDayOf,
  midSentence,
  movesLabel,
  pastDay,
  relativeDay,
  SLIPPING_MOVES,
  stepDay,
  stepProgress,
} from '@/utils';
import { hasMouse } from '@/utils/pointer';

import { resolveList } from './taskLists';
import { TaskSteps } from './TaskSteps';

interface TaskRowProps {
  task: Task;
  /** When set, this row represents a single occurrence of a recurring task. */
  occurrenceDate?: ISODateString;
  /** The log entry for this occurrence, if one exists. */
  occurrenceLog?: TaskLogEntry;
  onToggle: () => void;
  /** With the press, so a desktop can read ⌘ and Shift on it (item 13). */
  onPress?: (e?: GestureResponderEvent) => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onReschedule?: () => void;
  /** Skip action shown in swipe-left for recurring occurrences. */
  onSkip?: () => void;
  /** Opens an actions menu: the non-swipe path to reschedule/skip/edit/delete,
   *  so these are reachable with a mouse or keyboard (web) and discoverable on
   *  every platform. When omitted, no menu affordance is shown. */
  onMore?: () => void;
  /** Multi-select mode: the leading control selects instead of completing, the
   *  whole row toggles selection, and swipe/menu actions are suppressed. */
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (e?: GestureResponderEvent) => void;
  /** The row is mid-completion: the checkbox shows checked so the check
   *  animation plays before the store mutation (and this row) lands. */
  pendingComplete?: boolean;
  /** Its list's name and dot; left off on the list's own page (item 12). */
  showList?: boolean;
  /** The row's element id on the web, for the keyboard cursor to scroll to. */
  rowId?: string;
}

/**
 * A single task line with rich swipe interactions:
 *   swipe right → complete (or roll a recurring task forward)
 *   swipe left  → reschedule · edit · delete
 * Falls back to a plain row when action handlers aren't provided (e.g. on the
 * dashboard, where only completion is wired up).
 */
function TaskRowImpl({
  task,
  occurrenceDate,
  occurrenceLog,
  onToggle,
  onPress,
  onEdit,
  onDelete,
  onReschedule,
  onSkip,
  onMore,
  selectable = false,
  selected = false,
  onToggleSelect,
  pendingComplete = false,
  showList = true,
  rowId,
}: TaskRowProps) {
  const theme = useTheme();
  const today = useToday();
  const swipeRef = useRef<Swipeable>(null);
  const [stepsOpen, setStepsOpen] = useState(false);
  // Its list, as renamed or recoloured (item 12).
  const lists = useTaskLists();
  const category = resolveList(task.category, lists, theme.colors.textMuted);
  const priority = PRIORITY_BY_ID[task.priority] ?? { tone: 'textFaint' as const };
  // `RECURRENCE_BY_ID` is built from RECURRENCE_OPTIONS, which has no 'custom'
  // entry (the composer offers it via a separate chip), so a custom-repeat task
  // would otherwise dereference `undefined.label` and crash the row. Fall back.
  const repeatWords = repeatLabel(task);

  // For occurrence rows, derive completed/overdue from the occurrence log.
  const isOccurrence = !!occurrenceDate;
  // A whole-row recurring task never sets `completed` (it rolls forward instead),
  // so without `isCompletedToday` a task ticked today kept rendering as open.
  const effectiveCompleted = isOccurrence
    ? occurrenceLog?.status === 'completed'
    : task.completed || isCompletedToday(task);
  // Settled for this day, whichever way it was settled: done, set aside, or
  // owned as missed. Skipped rows used to render exactly like open ones (full
  // contrast, no strike) so a decision you had already made kept reading as a
  // line still waiting to be ticked. The checkbox stays empty (it was not done)
  // and the label says which; the strike just stops it asking.
  const settled =
    effectiveCompleted || occurrenceLog?.status === 'skipped' || occurrenceLog?.status === 'missed';
  const effectiveDue = isOccurrence ? occurrenceDate : task.dueDate;
  const completedToday = !!task.completedAt && isToday(localDayOf(task.completedAt));
  const overdue = !effectiveCompleted && isPast(effectiveDue);
  const dueToday = !effectiveCompleted && !overdue && isToday(effectiveDue);
  // Three states, three weights: overdue shouts, due-today leans in, the rest
  // stays quiet. Anything further out is deliberately low-contrast.
  const dueTone = overdue
    ? theme.colors.danger
    : dueToday
      ? theme.colors.accentDeep
      : theme.colors.textMuted;

  // Skip applies to any recurring task, whether shown as an expanded occurrence
  // (Upcoming view) or as a whole row on its current due date (Today / All /
  // Overdue). Reschedule is for one-time tasks; a recurring task moves forward
  // by skipping/completing, so it swaps the reschedule slot for skip.
  const isRecurringTask = task.recurrence !== 'none';
  // A one-off's plan (0065), named when it isn't simply its due day.
  const plannedToday = !isOccurrence && !!task.plannedOn && isToday(task.plannedOn);
  const plannedLabel =
    !isOccurrence && task.plannedOn && !effectiveCompleted && task.plannedOn !== task.dueDate
      ? plannedToday
        ? 'Planned today'
        : isPast(task.plannedOn)
          ? `Planned ${midSentence(pastDay(task.plannedOn))}`
          : `Planned ${dayInWords(task.plannedOn)}`
      : undefined;
  // Steps for the day this row is about; ticked right here, opened out under
  // the row, so a checklist is never two taps deep.
  const day = stepDay(task, today, occurrenceDate);
  const steps = stepProgress(task, day);
  const showSteps = steps.total > 0 && !settled && !selectable;
  // Moved again and again (0066): said once it's a pattern, not on the first.
  const moved =
    !settled && (task.moves?.length ?? 0) >= SLIPPING_MOVES ? movesLabel(task) : undefined;
  const showSkip = !!onSkip && (isOccurrence || isRecurringTask);
  const showReschedule = !!onReschedule && !isOccurrence && !isRecurringTask;
  const hasRightActions = !!(showSkip || showReschedule || onEdit || onDelete);

  function close() {
    swipeRef.current?.close();
  }

  // A shade off the card under a mouse: the paper in light, a lift in dark.
  const hoverColor = theme.isDark ? theme.colors.surfaceMuted : theme.colors.background;

  const renderLeftActions = (_progress: unknown, dragX: Animated.AnimatedInterpolation<number>) => {
    const scale = dragX.interpolate({
      inputRange: [0, 56, 80],
      outputRange: [0.4, 1, 1],
      extrapolate: 'clamp',
    });
    return (
      <View style={[styles.leftAction, { backgroundColor: theme.colors.success }]}>
        <Animated.View style={{ transform: [{ scale }] }}>
          <Ionicons
            name={task.completed ? 'arrow-undo' : 'checkmark'}
            size={24}
            color={theme.colors.onPrimary}
          />
        </Animated.View>
      </View>
    );
  };

  // Drawn behind the row before any swipe, so the web would tab to buttons nobody
  // can see. The ⋯ menu has the same actions for the keyboard and screen readers.
  const renderRightActions = () => (
    <View style={styles.rightActions} aria-hidden={Platform.OS === 'web'}>
      {showSkip && (
        <ActionButton
          label={`Skip ${task.title}`}
          icon="pause-outline"
          bg={theme.colors.accentSoft}
          fg={theme.colors.accentDeep}
          onPress={() => {
            close();
            onSkip?.();
          }}
        />
      )}
      {showReschedule && (
        <ActionButton
          label={`Reschedule ${task.title}`}
          icon="time-outline"
          bg={theme.colors.infoSoft}
          fg={theme.colors.info}
          onPress={() => {
            close();
            onReschedule();
          }}
        />
      )}
      {onEdit && (
        <ActionButton
          label={`Edit ${task.title}`}
          icon="create-outline"
          bg={theme.colors.backgroundDim}
          fg={theme.colors.textSecondary}
          onPress={() => {
            close();
            onEdit();
          }}
        />
      )}
      {onDelete && (
        <ActionButton
          label={`Delete ${task.title}`}
          icon="trash-outline"
          bg={theme.colors.dangerSoft}
          fg={theme.colors.danger}
          onPress={() => {
            close();
            onDelete();
          }}
        />
      )}
    </View>
  );

  return (
    <View>
      {/* No swiping with a mouse: a drag there plans the task on a day (item
          13), and the ⋯ menu and the keys do what the swipes do. A mouse drag
          used to start both at once. */}
      <Swipeable
        ref={swipeRef}
        enabled={!hasMouse}
        friction={2}
        leftThreshold={56}
        rightThreshold={40}
        overshootLeft={false}
        overshootRight={false}
        renderLeftActions={selectable || hasMouse ? undefined : renderLeftActions}
        renderRightActions={
          selectable || hasMouse || !hasRightActions ? undefined : renderRightActions
        }
        onSwipeableWillOpen={
          selectable
            ? undefined
            : (direction) => {
                if (direction === 'left') {
                  // Swiping right opens the left action → complete, then snap closed.
                  onToggle();
                  requestAnimationFrame(close);
                }
              }
        }
      >
        <Pressable
          holdsControls={!!(selectable || onPress)}
          onPress={selectable ? onToggleSelect : onPress}
          nativeID={rowId}
          // A named target rather than an unlabeled "generic" one: what a tap on
          // the row does, for a screen reader and a keyboard.
          accessibilityRole={selectable || onPress ? 'button' : undefined}
          accessibilityLabel={
            selectable ? `Select ${task.title}` : onPress ? `Open ${task.title}` : undefined
          }
          accessibilityState={selectable ? { selected } : undefined}
          // Under a mouse a row says it can be clicked (the web passes `hovered`).
          style={({ pressed, hovered }: PressableStateCallbackType & { hovered?: boolean }) => [
            styles.row,
            {
              backgroundColor: selected
                ? theme.colors.accentSoft
                : hovered && (selectable || onPress)
                  ? hoverColor
                  : theme.colors.surface,
            },
            pressed && (selectable || onPress) ? { opacity: 0.85 } : null,
          ]}
        >
          <Checkbox
            checked={selectable ? selected : pendingComplete || effectiveCompleted}
            onToggle={selectable ? (onToggleSelect ?? onToggle) : onToggle}
            color={selectable ? theme.colors.accent : category.color}
            accessibilityLabel={selectable ? `Select ${task.title}` : `Complete ${task.title}`}
          />
          <View style={styles.body}>
            <Text
              variant="body"
              style={[
                styles.title,
                settled && {
                  textDecorationLine: 'line-through',
                  color: theme.colors.textMuted,
                },
              ]}
              numberOfLines={2}
            >
              {task.title}
            </Text>

            <View style={styles.meta}>
              {showList && (
                <View style={styles.metaItem}>
                  <View style={[styles.categoryDot, { backgroundColor: category.color }]} />
                  <Text variant="caption" color="textMuted">
                    {category.label}
                  </Text>
                </View>
              )}
              {/* The plan beside the deadline (0065): "Planned today · Due in 7d". */}
              {plannedLabel && !settled && (
                <View style={styles.metaItem}>
                  <Ionicons
                    name="sunny-outline"
                    size={12}
                    color={plannedToday ? theme.colors.accentDeep : theme.colors.textMuted}
                  />
                  <Text
                    variant="caption"
                    style={{
                      color: plannedToday ? theme.colors.accentDeep : theme.colors.textMuted,
                      fontWeight: plannedToday ? '600' : '400',
                    }}
                  >
                    {plannedLabel}
                  </Text>
                </View>
              )}
              {task.someday && !isOccurrence && !settled && (
                <View style={styles.metaItem}>
                  <Ionicons name="file-tray-outline" size={12} color={theme.colors.textMuted} />
                  <Text variant="caption" color="textMuted">
                    Someday
                  </Text>
                </View>
              )}
              {effectiveDue && !effectiveCompleted && !isOccurrence && (
                <View style={styles.metaItem}>
                  <Ionicons
                    name={overdue ? 'alert-circle-outline' : 'calendar-outline'}
                    size={12}
                    color={dueTone}
                  />
                  <Text
                    variant="caption"
                    style={{ color: dueTone, fontWeight: overdue || dueToday ? '600' : '400' }}
                  >
                    {/* Beside a plan, the date has to say it's the deadline. */}
                    {plannedLabel ? dueWords(effectiveDue) : relativeDay(effectiveDue)}
                  </Text>
                </View>
              )}
              {isOccurrence && (
                <View style={styles.metaItem}>
                  <Ionicons name="calendar-outline" size={12} color={theme.colors.textMuted} />
                  <Text variant="caption" color="textMuted">
                    {/* A handled occurrence is history, not something owed:
                      "overdue" would be meaningless on it. */}
                    {effectiveCompleted || occurrenceLog
                      ? pastDay(occurrenceDate)
                      : relativeDay(occurrenceDate)}
                  </Text>
                </View>
              )}
              {/* A time set on the task has to show on the task. It ordered the
                agenda and drove the reminder but was invisible on the row
                itself, so a task scheduled for 9am looked identical to one with
                no time at all. `formatTimeLabel` renders a day part as
                "Morning" and a clock value as "9:00 AM", matching the agenda. */}
              {/* Gated on `settled`, not just completed: a time and a pending
                reminder on a row you have already set aside still read as
                something scheduled and waiting. */}
              {task.dueTime && !settled && (
                <View style={styles.metaItem}>
                  <Ionicons name="time-outline" size={12} color={theme.colors.textMuted} />
                  <Text variant="caption" color="textMuted">
                    {formatTimeLabel(task.dueTime)}
                  </Text>
                </View>
              )}
              {/* Only a reminder that can fire (0068): a day part's comes at its
                start; one with no day has nothing to fire on. */}
              {hasLiveReminder(task) && !settled && (
                <View style={styles.metaItem}>
                  <Ionicons name="notifications-outline" size={11} color={theme.colors.textFaint} />
                  <Text variant="caption" color="textMuted">
                    Reminder
                  </Text>
                </View>
              )}
              {occurrenceLog?.status === 'skipped' && (
                <View style={styles.metaItem}>
                  <Ionicons name="pause-circle-outline" size={12} color={theme.colors.accent} />
                  <Text variant="caption" color="accentDeep">
                    Skipped
                  </Text>
                </View>
              )}
              {/* The roll-forward's record of a day nobody decided about: an
                absence, as an untouched habit day is, not a verdict in red. */}
              {occurrenceLog?.status === 'missed' && (
                <View style={styles.metaItem}>
                  <Ionicons name="ellipse-outline" size={12} color={theme.colors.textFaint} />
                  <Text variant="caption" color="textMuted">
                    Passed
                  </Text>
                </View>
              )}
              {/* Only when it was finished on some *other* day. A struck-through
                title under a filled checkbox already says "done", and "Done
                Today" on today's list said it a second time in the row where it
                carried the least: the date is worth printing exactly when it
                is not the one you are looking at. */}
              {effectiveCompleted && !isOccurrence && task.completedAt && !completedToday && (
                <View style={styles.metaItem}>
                  <Ionicons
                    name="checkmark-circle-outline"
                    size={12}
                    color={theme.colors.textFaint}
                  />
                  <Text variant="caption" color="textMuted">
                    Done {pastDay(localDayOf(task.completedAt))}
                  </Text>
                </View>
              )}
              {/* On an occurrence too, while it's still to come: Upcoming shows a
                daily task once, and the row has to say it repeats. */}
              {task.recurrence !== 'none' && !(isOccurrence && settled) && (
                <View style={styles.metaItem}>
                  <Ionicons name="repeat" size={12} color={theme.colors.textFaint} />
                  <Text variant="caption" color="textMuted">
                    {repeatWords}
                  </Text>
                </View>
              )}
              {moved && (
                <View style={styles.metaItem}>
                  <Ionicons
                    name="swap-horizontal-outline"
                    size={12}
                    color={theme.colors.textMuted}
                  />
                  <Text variant="caption" color="textMuted">
                    {moved}
                  </Text>
                </View>
              )}
              {showSteps && (
                <Pressable
                  onPress={() => setStepsOpen((v) => !v)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`${stepsOpen ? 'Hide' : 'Show'} steps, ${steps.done} of ${steps.total} done`}
                  accessibilityState={{ expanded: stepsOpen }}
                  aria-expanded={stepsOpen}
                  style={({ pressed }) => [
                    styles.metaItem,
                    styles.stepsChip,
                    { borderColor: theme.colors.border },
                    pressed && { opacity: 0.6 },
                  ]}
                >
                  <Ionicons name="list-outline" size={12} color={theme.colors.textMuted} />
                  <Text variant="caption" color="textMuted">
                    {steps.done}/{steps.total}
                  </Text>
                  <Ionicons
                    name={stepsOpen ? 'chevron-up' : 'chevron-down'}
                    size={11}
                    color={theme.colors.textFaint}
                  />
                </Pressable>
              )}
              {(task.tags?.length ?? 0) > 0 && (
                <View style={styles.metaItem}>
                  <Ionicons name="pricetag-outline" size={11} color={theme.colors.textFaint} />
                  <Text variant="caption" color="textMuted" numberOfLines={1}>
                    {task
                      .tags!.slice(0, 3)
                      .map((t) => `#${t}`)
                      .join(' ')}
                  </Text>
                </View>
              )}
              {task.estimateMinutes ? (
                <View style={styles.metaItem}>
                  <Ionicons name="hourglass-outline" size={11} color={theme.colors.textFaint} />
                  <Text variant="caption" color="textMuted">
                    {formatDuration(task.estimateMinutes)}
                  </Text>
                </View>
              ) : null}
            </View>

            {task.description ? (
              <Text
                variant="caption"
                color="textMuted"
                numberOfLines={1}
                style={styles.description}
              >
                {task.description}
              </Text>
            ) : null}
          </View>

          <View style={styles.rightSide}>
            <View style={[styles.priorityDot, { backgroundColor: theme.colors[priority.tone] }]} />
            {onMore && !selectable && (
              <Pressable
                onPress={onMore}
                accessibilityRole="button"
                accessibilityLabel={`Actions for ${task.title}`}
                style={({ pressed }) => [styles.moreBtn, pressed && { opacity: 0.6 }]}
              >
                <Ionicons name="ellipsis-horizontal" size={18} color={theme.colors.textFaint} />
              </Pressable>
            )}
          </View>
        </Pressable>
      </Swipeable>
      {showSteps && stepsOpen && (
        <TaskSteps task={task} day={day} finished={settled} onFinish={onToggle} />
      )}
    </View>
  );
}

function ActionButton({
  label,
  icon,
  bg,
  fg,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  bg: string;
  fg: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      tabIndex={Platform.OS === 'web' ? -1 : undefined}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.actionBtn, { backgroundColor: bg }]}
    >
      <Ionicons name={icon} size={20} color={fg} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['md+'],
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  body: { flex: 1, gap: spacing.xs },
  title: { lineHeight: 20 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  stepsChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing['2xs'],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  categoryDot: { width: 7, height: 7, borderRadius: radius.xs },
  description: { marginTop: spacing['2xs'] },
  priorityDot: { width: 8, height: 8, borderRadius: radius.full },
  rightSide: { flexDirection: 'row', alignItems: 'center', gap: spacing['xs+'] },
  moreBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
  },
  leftAction: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingLeft: spacing['2xl'],
  },
  rightActions: { flexDirection: 'row', alignItems: 'stretch' },
  actionBtn: {
    width: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

/** "Due tomorrow", "Due in 7d", "Due Oct 27"; overdue says so on its own. */
function dueWords(date: string): string {
  const r = relativeDay(date);
  return r.endsWith('overdue') ? r : `Due ${midSentence(r)}`;
}

export const TaskRow = memo(TaskRowImpl);
