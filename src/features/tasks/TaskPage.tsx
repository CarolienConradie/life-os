import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { CATEGORY_BY_ID, PRIORITY_BY_ID } from '@/constants/tasks';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { useToday } from '@/store/todayStore';
import type { ISODateString } from '@/types';
import {
  dayInWords,
  isPlannedOn,
  isRecurring,
  isTaskDoneOn,
  isTaskOpenOn,
  localClock,
  pastDay,
  pendingSnoozes,
  remindersOf,
  snoozeOptions,
  stepDay,
  stepProgress,
  unresolvedCategoryLabel,
} from '@/utils';
import { logForDate } from '@/utils/recurrence';

import { offersPlanToday } from './planSuggestions';
import { RescheduleSheet } from './RescheduleSheet';
import { TaskComposer } from './TaskComposer';
import { aboutLines, linkParts, moveLines, occurrenceHistory } from './taskPageModel';
import { TaskSkipSheet } from './TaskSkipSheet';
import { TaskSteps } from './TaskSteps';
import { changeTasksWithUndo, deleteTasksWithUndo, snoozeWithUndo } from './taskUndo';

interface TaskPageProps {
  taskId: string;
  /** A repeat's occurrence the page was opened from — what Skip and Edit's
   *  "only this one" mean. */
  date?: ISODateString;
  /** Leaves the page: back on the phone, close in the desktop pane. */
  onClose: () => void;
  /** "close" for the pane beside the list; "back" for a pushed screen. */
  closeKind?: 'back' | 'close';
  /** Opened from its reminder: offer to remind again later (0068). */
  fromReminder?: boolean;
}

/**
 * A task, all of it, with what you can do to it: its notes with their links,
 * its dates — added, due, planned, done — and for a repeat, how its last
 * occurrences went. Every action is on the page and can be undone.
 *
 * It was a title, some chips and one button whose label could say the opposite
 * of what it did; and a row tap opened the edit form instead, so the page was
 * reachable only from ⋯ → Open.
 */
export function TaskPage({
  taskId,
  date,
  onClose,
  closeKind = 'back',
  fromReminder = false,
}: TaskPageProps) {
  const theme = useTheme();
  const today = useToday();
  const task = useTasksStore((s) => s.tasks.find((t) => t.id === taskId) ?? null);
  const toggle = useTasksStore((s) => s.toggle);
  const logOccurrence = useTasksStore((s) => s.logOccurrence);
  const reschedule = useTasksStore((s) => s.reschedule);
  const planFor = useTasksStore((s) => s.planFor);
  const setSomeday = useTasksStore((s) => s.setSomeday);
  const customCats = useSettingsStore((s) => s.customTaskCategories);
  const [editing, setEditing] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  // Snoozed from this page, for the bar to say so (0068).
  const [snoozed, setSnoozed] = useState<string | null>(null);

  const close = (
    <IconButton
      icon={closeKind === 'back' ? 'chevron-back' : 'close'}
      onPress={onClose}
      accessibilityLabel={closeKind === 'back' ? 'Go back' : 'Close'}
    />
  );

  if (!task) {
    return (
      <View>
        <View style={styles.header}>{close}</View>
        <Text variant="body" color="textMuted" center style={{ marginTop: spacing['5xl'] }}>
          This task is no longer available.
        </Text>
      </View>
    );
  }

  const repeating = isRecurring(task.recurrence);
  const category = CATEGORY_BY_ID[task.category] ??
    customCats.find((c) => c.id === task.category) ?? {
      label: unresolvedCategoryLabel(task.category),
      color: theme.colors.textMuted,
    };
  const priority = PRIORITY_BY_ID[task.priority];
  const history = repeating ? occurrenceHistory(task, today) : null;

  // What the one button does, said plainly. A repeating task is never
  // `completed`, so this offered "Mark complete" on one already done today —
  // and the tap un-ticked it.
  const action: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    variant: 'primary' | 'ghost';
    /** The toast after the tap — a tick that moves a repeat on leaves this
     *  button saying something else, so the way back is there. */
    done: string;
  } = !repeating
    ? task.completed
      ? {
          label: 'Mark as not done',
          icon: 'arrow-undo-outline',
          variant: 'ghost',
          done: `“${task.title}” is open again`,
        }
      : {
          label: 'Mark complete',
          icon: 'checkmark-outline',
          variant: 'primary',
          done: `Done “${task.title}”`,
        }
    : isTaskDoneOn(task, today)
      ? {
          label: 'Done today · Undo',
          icon: 'arrow-undo-outline',
          variant: 'ghost',
          done: `Took back today’s “${task.title}”`,
        }
      : isTaskOpenOn(task, today) || !task.dueDate
        ? {
            label: 'Mark complete',
            icon: 'checkmark-outline',
            variant: 'primary',
            done: `Done “${task.title}”`,
          }
        : // Nothing owed today: the tap does the next one early.
          {
            label: `Mark ${dayInWords(task.dueDate)}’s done`,
            icon: 'checkmark-outline',
            variant: 'ghost',
            done: `Done “${task.title}” for ${dayInWords(task.dueDate)}`,
          };

  const planned = isPlannedOn(task, today);
  const actions: {
    key: string;
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    tone?: string;
    onPress: () => void;
  }[] = [
    ...(repeating
      ? [
          {
            key: 'skip',
            icon: 'pause-outline' as const,
            label: 'Skip…',
            onPress: () => setSkipping(true),
          },
        ]
      : // A done one-off has no day left to move, plan or park.
        task.completed
        ? []
        : [
            {
              key: 'reschedule',
              icon: 'time-outline' as const,
              label: 'Reschedule…',
              onPress: () => setRescheduling(true),
            },
            ...(offersPlanToday(task, today)
              ? [
                  {
                    key: 'plan',
                    icon: 'sunny-outline' as const,
                    label: planned ? 'Take it off today' : 'Plan for today',
                    onPress: () =>
                      void changeTasksWithUndo(
                        [task.id],
                        planned
                          ? `Took “${task.title}” off today`
                          : `Planned “${task.title}” for today`,
                        () => planFor([task.id], planned ? undefined : today),
                      ),
                  },
                ]
              : []),
            {
              key: 'someday',
              icon: 'file-tray-outline' as const,
              label: task.someday ? 'Bring back from Someday' : 'Move to Someday',
              onPress: () =>
                void changeTasksWithUndo(
                  [task.id],
                  task.someday
                    ? `Brought back “${task.title}”`
                    : `Moved “${task.title}” to Someday`,
                  () => setSomeday([task.id], !task.someday),
                ),
            },
          ]),
    { key: 'edit', icon: 'create-outline', label: 'Edit', onPress: () => setEditing(true) },
    {
      key: 'delete',
      icon: 'trash-outline',
      label: 'Delete',
      tone: theme.colors.danger,
      onPress: () => {
        // Gone at once, back from the toast — and off this page, which would
        // otherwise say it is no longer available.
        deleteTasksWithUndo([task.id]);
        onClose();
      },
    },
  ];

  const about = aboutLines(task, today);
  // The occurrence the page was opened from, else the one owed next.
  const skipDate = date ?? task.dueDate ?? today;
  // Steps are ticked for that occurrence; a one-off's, for today.
  const day = stepDay(task, today, date);
  const steps = stepProgress(task, day);
  const finishedForDay = repeating ? !!logForDate(task, day) : task.completed;
  const finish = () =>
    void changeTasksWithUndo(
      [task.id],
      repeating && day !== today
        ? `Done “${task.title}” for ${dayInWords(day)}`
        : `Done “${task.title}”`,
      () => (repeating ? logOccurrence(task.id, day, 'completed') : toggle(task.id)),
    );

  return (
    <View>
      <View style={styles.header}>{close}</View>

      {/* Opened from its reminder and not done: when should it come back? */}
      {fromReminder && !finishedForDay && (
        <View style={[styles.snooze, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="notifications-outline" size={16} color={theme.colors.accentDeep} />
          {snoozed && pendingSnoozes(remindersOf(task), new Date()).length > 0 ? (
            <Text variant="caption" color="textSecondary" style={{ flex: 1 }}>
              {snoozed}
            </Text>
          ) : (
            <>
              <Text variant="caption" color="textSecondary">
                Remind me again
              </Text>
              <View style={styles.snoozeChoices}>
                {snoozeOptions(new Date()).map((o) => (
                  <Pressable
                    key={o.id}
                    onPress={() => {
                      const said =
                        o.id === 'hour'
                          ? 'I’ll remind you in an hour'
                          : `I’ll remind you ${o.id} at ${localClock(o.at.toISOString())}`;
                      setSnoozed(said);
                      void snoozeWithUndo(task.id, o.at, said);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Remind me again: ${o.label}`}
                    style={({ pressed }) => [
                      styles.snoozeChip,
                      { borderColor: theme.colors.accent },
                      pressed && { opacity: theme.interaction.pressedOpacity },
                    ]}
                  >
                    <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
                      {o.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </View>
      )}

      <View style={styles.titleBlock}>
        <View style={[styles.categoryDot, { backgroundColor: category.color }]} />
        <Text variant="title" style={styles.title}>
          {task.title}
        </Text>
      </View>
      <View style={styles.metaRow}>
        <Text variant="caption" color="textMuted">
          {category.label}
          {task.priority !== 'none' ? ` · ${priority.label} priority` : ''}
        </Text>
      </View>

      {task.description ? (
        <Text variant="body" color="textSecondary" style={styles.notes} selectable>
          {linkParts(task.description).map((p, i) =>
            p.url ? (
              <Text
                key={i}
                accessibilityRole="link"
                onPress={() => void Linking.openURL(p.url!)}
                style={{ color: theme.colors.accentDeep, textDecorationLine: 'underline' }}
              >
                {p.text}
              </Text>
            ) : (
              <React.Fragment key={i}>{p.text}</React.Fragment>
            ),
          )}
        </Text>
      ) : null}

      <Button
        label={action.label}
        icon={action.icon}
        variant={action.variant}
        onPress={() => void changeTasksWithUndo([task.id], action.done, () => toggle(task.id))}
        style={styles.completeBtn}
      />

      <View style={styles.actions}>
        {actions.map((a) => (
          <Pressable
            key={a.key}
            onPress={a.onPress}
            accessibilityRole="button"
            accessibilityLabel={a.label}
            style={({ pressed }) => [
              styles.action,
              { borderColor: theme.colors.border },
              pressed && { opacity: theme.interaction.pressedOpacity },
            ]}
          >
            <Ionicons name={a.icon} size={16} color={a.tone ?? theme.colors.textSecondary} />
            <Text
              variant="caption"
              style={{ color: a.tone ?? theme.colors.textSecondary, fontWeight: '600' }}
            >
              {a.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <Text variant="label" color="textMuted">
            Steps
          </Text>
          {steps.total > 0 ? (
            <Text variant="caption" color="textMuted">
              {steps.done} of {steps.total}
              {repeating ? ` · ${dayInWords(day)}` : ''}
            </Text>
          ) : null}
        </View>
        <TaskSteps task={task} day={day} finished={finishedForDay} onFinish={finish} full />
      </View>

      <View style={styles.section}>
        <Text variant="label" color="textMuted">
          About
        </Text>
        {about.map((line) => (
          <View key={line.text} style={styles.aboutRow}>
            <Ionicons name={line.icon} size={15} color={theme.colors.textMuted} />
            <Text variant="body" color="textSecondary" style={{ flex: 1 }}>
              {line.text}
            </Text>
          </View>
        ))}
      </View>

      {/* Each time its day moved (0066): a task moved four times read exactly
          like one never moved. */}
      {task.moves && task.moves.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text variant="label" color="textMuted">
              Moved
            </Text>
            <Text variant="caption" color="textMuted">
              {task.moves.length === 1 ? 'Once' : `${task.moves.length} times`}
            </Text>
          </View>
          {moveLines(task).map((line, i) => (
            <View key={i} style={styles.historyRow}>
              <Ionicons name="swap-horizontal-outline" size={15} color={theme.colors.textMuted} />
              <Text variant="body" color="textSecondary" style={{ flex: 1 }}>
                {line.text}
              </Text>
              <Text variant="caption" color="textFaint">
                {line.when}
              </Text>
            </View>
          ))}
        </View>
      )}

      {history && (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text variant="label" color="textMuted">
              Recent days
            </Text>
            {history.summary ? (
              <Text variant="caption" color="textMuted">
                {history.summary}
              </Text>
            ) : null}
          </View>
          {history.lines.length === 0 ? (
            <Text variant="body" color="textMuted">
              Nothing recorded yet
              {task.dueDate && task.dueDate > today
                ? ` — the first is ${dayInWords(task.dueDate)}`
                : ''}
              .
            </Text>
          ) : (
            history.lines.map((line) => (
              <View key={line.date} style={styles.historyRow}>
                <View
                  style={[
                    styles.dot,
                    {
                      backgroundColor:
                        line.status === 'completed'
                          ? theme.colors.success
                          : line.status === 'skipped'
                            ? theme.colors.accent
                            : theme.colors.textFaint,
                    },
                  ]}
                />
                <Text variant="body" style={{ width: 120 }} color="textSecondary">
                  {pastDay(line.date)}
                </Text>
                <Text variant="body" color="textMuted" style={{ flex: 1 }}>
                  {line.label}
                </Text>
              </View>
            ))
          )}
        </View>
      )}

      <TaskComposer
        visible={editing}
        task={task}
        occurrenceDate={date}
        onClose={() => setEditing(false)}
      />
      <TaskSkipSheet
        task={
          skipping
            ? {
                task,
                date: skipDate,
                log: logForDate(task, skipDate),
                key: `${task.id}-${skipDate}`,
              }
            : null
        }
        onClose={() => setSkipping(false)}
      />
      <RescheduleSheet
        task={rescheduling ? task : null}
        onClose={() => setRescheduling(false)}
        onPick={(dueDate) =>
          void changeTasksWithUndo(
            [task.id],
            dueDate
              ? `Moved “${task.title}” to ${dayInWords(dueDate)}`
              : `Took the date off “${task.title}”`,
            () => reschedule(task.id, dueDate),
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
  },
  titleBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    marginTop: spacing.md,
  },
  categoryDot: { width: 10, height: 10, borderRadius: radius.full },
  title: { flex: 1 },
  metaRow: { marginTop: spacing.xs, marginLeft: spacing.lg },
  notes: { marginTop: spacing.md },
  completeBtn: { marginTop: spacing.xl },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 36,
  },
  section: { marginTop: spacing.xl, gap: spacing.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  aboutRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 28 },
  dot: { width: 8, height: 8, borderRadius: radius.full },
  snooze: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    marginTop: spacing.sm,
  },
  // Its own line, so the choices wrap rather than run off a phone's edge.
  snoozeChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, width: '100%' },
  snoozeChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
