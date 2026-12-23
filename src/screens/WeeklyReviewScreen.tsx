import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { Pressable } from '@/components/Pressable';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { RescheduleSheet } from '@/features';
import { ReviewList } from '@/features/tasks/ReviewList';
import { slipWords } from '@/features/tasks/SlippingSheet';
import { changeTasksWithUndo, deleteTasksWithUndo } from '@/features/tasks/taskUndo';
import {
  doneThisWeek,
  overdueForReview,
  sweepForReview,
  weekAhead,
} from '@/features/tasks/weeklyReview';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { useToday } from '@/store/todayStore';
import type { Task } from '@/types';
import {
  dayHeading,
  dayInWords,
  formatDuration,
  isRecurring,
  localDayOf,
  midSentence,
  pastDay,
  relativeDay,
  slippingTasks,
} from '@/utils';

type Nav = NativeStackNavigationProp<AppStackParamList>;

const STEPS = ['Overdue', 'Slipping', 'The week ahead', 'Anytime and Someday', 'What got done'];

/**
 * A guided weekly review: five short questions, one screen each, what's
 * overdue, what keeps moving, what the week ahead holds against its free time,
 * what's waiting with no day, and what got done. Each decision has its undo;
 * nothing is scored. Finishing records the review, so Today stops offering it
 * for the week.
 *
 * `lastWeeklyReviewAt` and `markWeeklyReviewed` were kept in settings with
 * nothing to review.
 */
export function WeeklyReviewScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const markWeeklyReviewed = useSettingsStore((s) => s.markWeeklyReviewed);
  const [step, setStep] = useState(0);

  const close = () =>
    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Tabs', { screen: 'Tasks' });
  const finish = () => {
    markWeeklyReviewed();
    close();
  };
  const last = step === STEPS.length - 1;

  return (
    <Screen scroll narrow>
      <View style={styles.header}>
        <IconButton icon="close" onPress={close} accessibilityLabel="Close the review" />
        <View style={{ flex: 1 }}>
          <Text variant="title" heading={1}>
            Weekly review
          </Text>
          <Text variant="caption" color="textMuted">
            {step + 1} of {STEPS.length} · {STEPS[step]}
          </Text>
        </View>
      </View>
      <View style={styles.progress} accessibilityElementsHidden>
        {STEPS.map((s, i) => (
          <View
            key={s}
            style={[
              styles.progressStep,
              { backgroundColor: i <= step ? theme.colors.accent : theme.colors.border },
            ]}
          />
        ))}
      </View>

      {/* Each step reads its tasks as it opens, so what an earlier step
          settled isn't asked about again. */}
      <View style={styles.body}>
        {step === 0 && <OverdueStep />}
        {step === 1 && <SlippingStep />}
        {step === 2 && (
          <WeekAheadStep
            onOpenDay={(date) =>
              navigation.navigate('Tabs', { screen: 'Timeline', params: { date } })
            }
          />
        )}
        {step === 3 && <SweepStep />}
        {step === 4 && <DoneStep />}
      </View>

      <View style={styles.footer}>
        {step > 0 && <Button label="Back" variant="ghost" onPress={() => setStep((s) => s - 1)} />}
        <View style={{ flex: 1 }} />
        <Button
          label={last ? 'Finish' : 'Next'}
          icon={last ? 'checkmark-outline' : 'arrow-forward'}
          onPress={() => (last ? finish() : setStep((s) => s + 1))}
        />
      </View>
    </Screen>
  );
}

/** Overdue, one at a time, each with what can be done about it. */
function OverdueStep() {
  const theme = useTheme();
  const today = useToday();
  const tasks = useTasksStore((s) => s.tasks);
  const reschedule = useTasksStore((s) => s.reschedule);
  const setSomeday = useTasksStore((s) => s.setSomeday);
  const logOccurrence = useTasksStore((s) => s.logOccurrence);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => overdueForReview(tasks, today), []);
  const [index, setIndex] = useState(0);
  const [rescheduling, setRescheduling] = useState<Task | null>(null);
  const next = () => setIndex((i) => i + 1);

  if (rows.length === 0) {
    return <Quiet text="Nothing overdue. A clear place to start." />;
  }
  if (index >= rows.length) {
    return (
      <Quiet
        text={`That’s all ${rows.length} of them.`}
        action={{ label: 'Go through them again', onPress: () => setIndex(0) }}
      />
    );
  }

  const task = tasks.find((t) => t.id === rows[index]!.id) ?? rows[index]!;
  const repeating = isRecurring(task.recurrence);
  const due = task.dueDate!;
  const act = (said: string, change: () => Promise<void>) => {
    void changeTasksWithUndo([task.id], said, change);
    next();
  };
  const choices: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    tone?: string;
    onPress: () => void;
  }[] = repeating
    ? [
        {
          label: 'Done',
          icon: 'checkmark-outline',
          onPress: () =>
            act(`Done “${task.title}” for ${dayInWords(due)}`, () =>
              logOccurrence(task.id, due, 'completed'),
            ),
        },
        {
          label: 'Skip it',
          icon: 'pause-outline',
          onPress: () =>
            act(`Skipped “${task.title}” for ${dayInWords(due)}`, () =>
              logOccurrence(task.id, due, 'skipped'),
            ),
        },
      ]
    : [
        {
          label: 'Do today',
          icon: 'sunny-outline',
          onPress: () => act(`Moved “${task.title}” to today`, () => reschedule(task.id, today)),
        },
        { label: 'Reschedule…', icon: 'time-outline', onPress: () => setRescheduling(task) },
        {
          label: 'Someday',
          icon: 'file-tray-outline',
          onPress: () => act(`Moved “${task.title}” to Someday`, () => setSomeday([task.id], true)),
        },
        {
          label: 'Delete',
          icon: 'trash-outline',
          tone: theme.colors.danger,
          onPress: () => {
            deleteTasksWithUndo([task.id]);
            next();
          },
        },
      ];

  return (
    <View style={styles.step}>
      <Text variant="caption" color="textMuted">
        {index + 1} of {rows.length}, one at a time.
      </Text>
      <View
        style={[
          styles.card,
          { borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
        ]}
      >
        <Text variant="heading" heading={2}>
          {task.title}
        </Text>
        <Text variant="caption" color="textMuted">
          Due {midSentence(dayHeading(due))} · {relativeDay(due)}
          {repeating ? ' · a repeat' : ''}
        </Text>
        <View style={styles.choices}>
          {choices.map((c) => (
            <Choice key={c.label} {...c} />
          ))}
          <Choice label="Leave it" icon="arrow-forward" onPress={next} />
        </View>
      </View>
      <RescheduleSheet
        task={rescheduling}
        onClose={() => setRescheduling(null)}
        onPick={(dueDate) => {
          const t = rescheduling!;
          setRescheduling(null);
          act(
            dueDate
              ? `Moved “${t.title}” to ${dayInWords(dueDate)}`
              : `Took the date off “${t.title}”`,
            () => reschedule(t.id, dueDate),
          );
        }}
      />
    </View>
  );
}

/** What keeps moving (item 8), asked the same way as its sheet. */
function SlippingStep() {
  const today = useToday();
  const tasks = useTasksStore((s) => s.tasks);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => slippingTasks(tasks, today), []);
  return (
    <View style={styles.step}>
      <Text variant="caption" color="textMuted">
        These keep moving. Plan one for today, park it, or let it go.
      </Text>
      {rows.length === 0 ? (
        <Quiet text="Nothing slipping. Every task is where you left it." />
      ) : (
        <ReviewList
          rows={rows}
          meta={(t) => slipWords(t, today)}
          choices={['plan', 'park', 'delete']}
        />
      )}
    </View>
  );
}

/** The seven days ahead, each one's load against its free time. */
function WeekAheadStep({ onOpenDay }: { onOpenDay: (date: string) => void }) {
  const theme = useTheme();
  const today = useToday();
  const tasks = useTasksStore((s) => s.tasks);
  const routines = useRoutinesStore((s) => s.routines);
  const start = useSettingsStore((s) => s.dateTimePrefs.dayStartMinutes);
  const end = useSettingsStore((s) => s.dateTimePrefs.dayEndMinutes);
  const days = useMemo(() => {
    const now = new Date();
    return weekAhead(
      tasks,
      routines,
      today,
      { start, end },
      today,
      now.getHours() * 60 + now.getMinutes(),
    );
  }, [tasks, routines, today, start, end]);
  const window = Math.max(1, end - start);

  return (
    <View style={styles.step}>
      <Text variant="caption" color="textMuted">
        What each day holds, against the free time the Plan tab sees. Tap a day to plan it.
      </Text>
      {days.map((d) => {
        const busy = Math.min(1, (window - d.free + d.unscheduled) / window);
        return (
          <Pressable
            key={d.date}
            onPress={() => onOpenDay(d.date)}
            accessibilityRole="button"
            accessibilityLabel={`${dayHeading(d.date)}: ${d.taskCount} tasks, ${formatDuration(d.free) || 'no time'} free${d.over > 0 ? `, ${formatDuration(d.over)} more than fits` : ''}`}
            style={({ pressed }) => [
              styles.day,
              { borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
              pressed && { opacity: theme.interaction.pressedOpacity },
            ]}
          >
            <View style={styles.dayHead}>
              <Text variant="bodyStrong">{dayHeading(d.date)}</Text>
              <Text variant="caption" color={d.over > 0 ? 'danger' : 'textMuted'}>
                {d.over > 0
                  ? `${formatDuration(d.over)} more than fits`
                  : `${formatDuration(d.free) || 'No time'} free`}
              </Text>
            </View>
            <Text variant="caption" color="textMuted">
              {d.taskCount === 0
                ? 'Nothing planned'
                : `${d.taskCount} ${d.taskCount === 1 ? 'task' : 'tasks'} · ~${formatDuration(d.planned)}`}
            </Text>
            <View style={[styles.bar, { backgroundColor: theme.colors.backgroundDim }]}>
              <View
                style={[
                  styles.barFill,
                  {
                    width: `${Math.round(busy * 100)}%`,
                    backgroundColor: d.over > 0 ? theme.colors.danger : theme.colors.accent,
                  },
                ]}
              />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** What's waiting with no day, and what's parked: plan, keep, or let go. */
function SweepStep() {
  const today = useToday();
  const tasks = useTasksStore((s) => s.tasks);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { anytime, someday } = useMemo(() => sweepForReview(tasks, today), []);
  if (anytime.length === 0 && someday.length === 0) {
    return <Quiet text="Nothing waiting without a day, and nothing parked." />;
  }
  return (
    <View style={styles.step}>
      {anytime.length > 0 && (
        <>
          <Text variant="label" color="textMuted">
            Anytime (no day yet)
          </Text>
          <ReviewList
            rows={anytime}
            meta={(t) =>
              t.plannedOn
                ? `Planned ${midSentence(pastDay(t.plannedOn))}, not done`
                : `Added ${midSentence(pastDay(localDayOf(t.createdAt)))}`
            }
            choices={['plan', 'park', 'keep', 'delete']}
          />
        </>
      )}
      {someday.length > 0 && (
        <>
          <Text variant="label" color="textMuted" style={{ marginTop: spacing.md }}>
            Someday (parked)
          </Text>
          <ReviewList rows={someday} meta={() => 'Parked'} choices={['plan', 'keep', 'delete']} />
        </>
      )}
    </View>
  );
}

/** What got done: a count and the list. No score, no streak, no comparison. */
function DoneStep() {
  const theme = useTheme();
  const today = useToday();
  const tasks = useTasksStore((s) => s.tasks);
  const done = useMemo(() => doneThisWeek(tasks, today), [tasks, today]);
  if (done.length === 0) {
    return <Quiet text="Nothing ticked off this week, and that’s allowed. A new one starts now." />;
  }
  return (
    <View style={styles.step}>
      <Text variant="heading" heading={2}>
        {done.length} {done.length === 1 ? 'thing' : 'things'} done this week
      </Text>
      {done.map((d) => (
        <View key={`${d.id}-${d.date}`} style={styles.doneRow}>
          <Ionicons name="checkmark-circle-outline" size={16} color={theme.colors.success} />
          <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>
            {d.title}
          </Text>
          <Text variant="caption" color="textMuted">
            {pastDay(d.date)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Choice({
  label,
  icon,
  tone,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone?: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const color = tone ?? theme.colors.textSecondary;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.choice,
        { borderColor: theme.colors.border },
        pressed && { opacity: theme.interaction.pressedOpacity },
      ]}
    >
      <Ionicons name={icon} size={16} color={color} />
      <Text variant="caption" style={{ color, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function Quiet({
  text,
  action,
}: {
  text: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={styles.quiet}>
      <Text variant="body" color="textMuted" center>
        {text}
      </Text>
      {action && <Button label={action.label} variant="ghost" onPress={action.onPress} />}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingTop: spacing.sm },
  progress: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.md },
  progressStep: { flex: 1, height: 4, borderRadius: radius.full },
  body: { marginTop: spacing.xl, minHeight: 240 },
  step: { gap: spacing.md },
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  day: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dayHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bar: { height: 6, borderRadius: radius.full, overflow: 'hidden', marginTop: spacing.xs },
  barFill: { height: '100%', borderRadius: radius.full },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  quiet: { paddingVertical: spacing['3xl'], gap: spacing.md, alignItems: 'center' },
  footer: { flexDirection: 'row', alignItems: 'center', marginTop: spacing['2xl'] },
});
