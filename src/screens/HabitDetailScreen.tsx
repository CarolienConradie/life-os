import Ionicons from '@expo/vector-icons/Ionicons';
import { type RouteProp, useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { HabitIcon } from '@/components/HabitIcon';
import { IconButton } from '@/components/IconButton';
import { ProgressRing } from '@/components/ProgressRing';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Switch } from '@/components/Switch';
import { Text } from '@/components/Text';
import {
  cadenceLabel,
  formatReminderTime,
  HABIT_CATEGORY_BY_ID,
  timesLabel,
  WEEKDAYS,
} from '@/constants/habits';
import { radius, spacing } from '@/constants/theme';
import {
  ChallengeCard,
  HabitAmountSheet,
  HabitComposer,
  HabitDaySheet,
  HabitHeatmap,
  HabitNotesList,
  HabitPauseSheet,
  HabitSkipSheet,
  HabitTimer,
} from '@/features';
import { useGraceStreak } from '@/hooks/useGraceStreak';
import { useKept } from '@/hooks/useKept';
import { useSheetRoute } from '@/hooks/useSheetRoute';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useHabitsStore } from '@/store/habitsStore';
import { useUndoStore } from '@/store/undoStore';
import { logTap } from '@/store/usageLog';
import type { Habit } from '@/types';
import {
  addDays,
  allowanceLabel,
  animateLayout,
  buildHabitFindings,
  buildHabitRollUp,
  confirmDialog,
  dayAmount,
  formatAmount,
  formatDate,
  haptic,
  isMeasured,
  isQuitHabit,
  isScheduledOn,
  isSpanCadence,
  longestStreak,
  paceLabel,
  pauseAround,
  pausedDaysBetween,
  pauseLabel,
  periodCompletions,
  progressForPeriod,
  quitRun,
  slipsOn,
  slipsWithin,
  slipsWord,
  spanWord,
  streakUnits,
  todayISO,
  totalCompletions,
  weekProgress,
} from '@/utils';

type DetailRoute = RouteProp<AppStackParamList, 'HabitDetail'>;

export function HabitDetailScreen() {
  const theme = useTheme();
  const { visible, close } = useSheetRoute();
  const route = useRoute<DetailRoute>();
  const { habitId } = route.params;

  const habit = useKept(
    useHabitsStore((s) => s.habits.find((h) => h.id === habitId)),
    close,
  );
  const markComplete = useHabitsStore((s) => s.markComplete);
  const undoComplete = useHabitsStore((s) => s.undoComplete);
  const setReminder = useHabitsStore((s) => s.setReminder);
  const archive = useHabitsStore((s) => s.archive);
  const updateHabit = useHabitsStore((s) => s.update);
  const unarchive = useHabitsStore((s) => s.unarchive);
  const pauseHabit = useHabitsStore((s) => s.pause);
  const resumeHabit = useHabitsStore((s) => s.resume);
  const remove = useHabitsStore((s) => s.remove);
  const restore = useHabitsStore((s) => s.restore);
  const pushUndo = useUndoStore((s) => s.push);
  const streakOf = useGraceStreak();

  const [editing, setEditing] = useState(false);
  // A past day opened from the heatmap, and the same day handed to the skip
  // sheet when a reason or a note is wanted.
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [skipDay, setSkipDay] = useState<string | null>(null);
  // The day an amount is being logged for, on a measured habit.
  const [amountDay, setAmountDay] = useState<string | null>(null);
  const [pausing, setPausing] = useState(false);

  if (!habit) {
    return (
      <SheetOrModal visible={visible} onClose={close} title="Habit">
        <Text variant="body" color="textMuted" center style={styles.gone}>
          This habit is no longer available.
        </Text>
      </SheetOrModal>
    );
  }

  const category = HABIT_CATEGORY_BY_ID[habit.category] ?? {
    label: habit.category,
    color: theme.colors.accent,
    icon: 'ellipse-outline',
    id: habit.category,
  };
  const accent = habit.color || category.color;
  const target = Math.max(1, habit.targetPerPeriod);
  const done = periodCompletions(habit, todayISO());
  const spanned = isSpanCadence(habit.cadence);
  const today = todayISO();
  // A day the habit isn't scheduled on is still loggable — said, not hidden.
  // Short enough for the ring; the line under it gives a stretch its length.
  const periodLabel = spanned
    ? habit.cadence === 'perDays'
      ? 'this stretch'
      : spanWord(habit)
    : isScheduledOn(habit, today)
      ? 'today'
      : 'not due today';
  const streakText = (n: number) =>
    habit.cadence === 'weekly'
      ? `${n}wk`
      : habit.cadence === 'perMonth'
        ? `${n}mo`
        : habit.cadence === 'perDays'
          ? `${n}×${habit.intervalDays ?? 7}d`
          : `${n}d`;
  const week = weekProgress(habit, today);
  const times = timesLabel(habit);
  // Not for an archived habit: the days since it was set down would count as
  // missed, and nothing records when that was.
  const quitting = isQuitHabit(habit);
  const recent = habit.archived || quitting ? null : recentRecord(habit, today);
  const scheduleLog = habit.scheduleLog ?? [];
  const latest = scheduleLog.length > 1 ? scheduleLog[scheduleLog.length - 1] : undefined;
  const previous = scheduleLog.length > 1 ? scheduleLog[scheduleLog.length - 2] : undefined;
  // A pause under way, or the next one coming.
  const pause = pauseAround(habit, today);
  const pauseStarted = !!pause && pause.from <= today;

  function onMark() {
    logTap('habit.tick');
    haptic.success();
    animateLayout();
    markComplete(habit!.id);
  }
  function onUndo() {
    if (done === 0 && !(habit && isMeasured(habit) && dayAmount(habit, todayISO()) > 0)) return;
    haptic.light();
    animateLayout();
    undoComplete(habit!.id);
  }

  function toggleReminder(enabled: boolean) {
    setReminder(habit!.id, {
      enabled,
      time: habit!.reminderTime ?? '08:00',
      weekday: habit!.reminderWeekday ?? 1,
    });
  }

  async function confirmArchive() {
    const ok = await confirmDialog({
      title: 'Archive habit',
      message: `Hide “${habit!.name}” from your lists? Its history is kept, and you can restore it from Archived at the foot of Habits.`,
      confirmLabel: 'Archive',
    });
    if (!ok) return;
    const { id, name } = habit!;
    archive(id);
    pushUndo(`Archived "${name}"`, () => {
      void unarchive(id);
    });
    close();
  }

  function confirmDelete() {
    const snapshot = habit!;
    void remove(snapshot.id);
    pushUndo(`Deleted "${snapshot.name}"`, () => {
      void restore(snapshot);
    });
  }

  const reminderSummary = habit.reminderEnabled
    ? habit.cadence === 'weekly'
      ? `${WEEKDAYS.find((d) => d.value === (habit.reminderWeekday ?? 1))?.label ?? 'Mon'} · ${formatReminderTime(habit.reminderTime)}`
      : spanned
        ? `${formatReminderTime(habit.reminderTime)}, near the end while it’s short`
        : `${cadenceLabel(habit)} · ${formatReminderTime(habit.reminderTime)}`
    : 'Off';

  return (
    <SheetOrModal
      visible={visible}
      onClose={close}
      title={habit.name}
      scroll
      headerRight={
        <IconButton
          icon="create-outline"
          tone="soft"
          size={18}
          onPress={() => setEditing(true)}
          accessibilityLabel="Edit habit"
        />
      }
    >
      <View style={styles.page}>
        {/* Identity */}
        <View style={styles.identity}>
          <View style={[styles.icon, { backgroundColor: accent + '22' }]}>
            <HabitIcon icon={habit.icon} size={26} color={accent} />
          </View>
          <Text variant="caption" color="textMuted" center>
            {(quitting
              ? [category.label, 'Quitting', allowanceLabel(habit.allowance)]
              : [category.label, cadenceLabel(habit), times]
            )
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {habit.archived && (
            <Text variant="caption" color="textMuted" center>
              Archived: out of your lists, history kept.
            </Text>
          )}
          {/* An edited schedule says when, and what it was: the days before it
            are still read by the old one (utils/habitSchedule.ts). */}
          {previous && latest && (
            <Text variant="caption" color="textMuted" center>
              {`Since ${formatDate(latest.from)}; before that ${cadenceLabel(previous).toLowerCase()}.`}
            </Text>
          )}
          {pause && (
            <Card
              padding={12}
              style={[styles.pauseBanner, { backgroundColor: theme.colors.backgroundDim }]}
            >
              <Ionicons name="pause-circle-outline" size={18} color={theme.colors.textMuted} />
              <Text variant="caption" color="textSecondary" style={{ flex: 1 }}>
                {pauseStarted
                  ? pauseLabel(pause, formatDate)
                  : `Pausing from ${formatDate(pause.from)}${pause.until ? ` to ${formatDate(pause.until)}` : ''}`}
              </Text>
              <Button
                label={pauseStarted ? 'Resume' : 'Cancel'}
                variant="ghost"
                size="sm"
                fullWidth={false}
                onPress={() => void resumeHabit(habit.id)}
              />
            </Card>
          )}
          {habit.description ? (
            <Text variant="body" color="textSecondary" center style={styles.description}>
              {habit.description}
            </Text>
          ) : null}
        </View>

        <ChallengeCard
          habit={habit}
          onKeepGoing={() => void updateHabit(habit.id, { endDate: undefined })}
          onArchive={() => void confirmArchive()}
        />

        {quitting ? (
          <QuitBody habit={habit} accent={accent} onDayPress={setOpenDay} />
        ) : (
          <>
            {/* Progress + mark/undo */}
            <Card padding={20} style={styles.progressCard}>
              <ProgressRing
                progress={
                  isMeasured(habit)
                    ? Math.min(1, dayAmount(habit, today) / habit.measure.target)
                    : progressForPeriod(habit)
                }
                size={108}
                strokeWidth={9}
                color={accent}
                label={
                  isMeasured(habit)
                    ? formatAmount(dayAmount(habit, today), habit.measure)
                    : `${done}/${target}`
                }
                caption={
                  isMeasured(habit)
                    ? // Short enough for the ring; the screen is already today's.
                      `of ${formatAmount(habit.measure.target, habit.measure)}`
                    : periodLabel
                }
              />
              {spanned && (
                <Text variant="caption" color="textMuted" center>
                  {paceLabel(habit, today)}
                </Text>
              )}
              <View style={styles.controls}>
                <IconButton
                  icon="remove"
                  tone="soft"
                  onPress={onUndo}
                  accessibilityLabel={
                    isMeasured(habit) ? 'Take off the last amount' : 'Undo one completion'
                  }
                />
                {isMeasured(habit) ? (
                  <Button
                    label="Log an amount"
                    icon="add"
                    onPress={() => setAmountDay(today)}
                    fullWidth={false}
                    size="md"
                    variant={done >= target ? 'secondary' : 'primary'}
                  />
                ) : (
                  <Button
                    label={done >= target ? 'Completed' : 'Mark complete'}
                    icon={done >= target ? 'checkmark' : 'add'}
                    onPress={onMark}
                    fullWidth={false}
                    size="md"
                    variant={done >= target ? 'secondary' : 'primary'}
                  />
                )}
                <IconButton
                  icon="add"
                  tone="soft"
                  onPress={isMeasured(habit) ? () => setAmountDay(today) : onMark}
                  accessibilityLabel={isMeasured(habit) ? 'Log an amount' : 'Add one completion'}
                />
              </View>
              {/* Minutes habits only; renders nothing for the rest. */}
              <HabitTimer habit={habit} variant="button" />
            </Card>

            {/* Streak stats */}
            <View style={styles.statRow}>
              <Stat
                label="Current"
                value={streakText(streakOf(habit))}
                icon="flame-outline"
                tone={accent}
              />
              <Stat
                label="Longest"
                value={streakText(longestStreak(habit))}
                icon="trophy-outline"
                tone={theme.colors.warning}
              />
              {/* Out of the days it is scheduled this week — or a span habit's
            sessions across its own span — never out of seven. */}
              <Stat
                label={spanned ? capitalise(spanWord(habit)) : 'This week'}
                value={week.due > 0 ? `${week.done}/${week.due}` : '–'}
                icon="calendar-outline"
                tone={theme.colors.info}
              />
              <Stat
                label="Total"
                value={`${totalCompletions(habit)}`}
                icon="checkmark-done-outline"
                tone={theme.colors.success}
              />
            </View>

            {/* The forgiving number beside the strict one, never instead of it. A
          streak of 0 after one owned miss is true; so is "29 of 30", and the
          two together are the fair account. Read from the same roll-up as
          Analytics, so the two screens give one rate for one habit. */}
            {recent && (
              <Card padding={16} style={styles.recentCard}>
                <Text variant="label" color="textMuted">
                  Last 30 days
                </Text>
                <Text variant="heading">{recent.headline}</Text>
                {recent.lines.map((line) => (
                  <Text key={line} variant="caption" color="textMuted" style={styles.recentLine}>
                    {line}
                  </Text>
                ))}
              </Card>
            )}

            <View style={styles.graceNote}>
              <Ionicons name="leaf-outline" size={13} color={theme.colors.textMuted} />
              <Text variant="caption" color="textMuted" style={{ flex: 1 }}>
                {spanned
                  ? `Only a whole ${spanNoun(habit)} short of its target ends a streak, and the current one is still open. Pauses and skips you record don't.`
                  : "Only a due day left blank ends a streak. Days it isn't due, pauses and skips you record don't."}
              </Text>
            </View>

            {/* History heatmap */}
            <View style={styles.section}>
              <Text variant="label" color="textMuted" style={styles.sectionLabel}>
                Completion history
              </Text>
              <Card padding={16}>
                <HabitHeatmap habit={habit} onDayPress={setOpenDay} />
              </Card>
            </View>

            <HabitNotesList habit={habit} onOpenDay={setOpenDay} />

            {/* Reminder */}
            <View style={styles.section}>
              <Text variant="label" color="textMuted" style={styles.sectionLabel}>
                Reminder
              </Text>
              <Card padding={16}>
                <View style={styles.reminderRow}>
                  <View
                    style={[styles.reminderIcon, { backgroundColor: theme.colors.backgroundDim }]}
                  >
                    <Ionicons
                      name="notifications-outline"
                      size={18}
                      color={theme.colors.textSecondary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">Reminder</Text>
                    <Text variant="caption" color="textMuted">
                      {reminderSummary}
                    </Text>
                  </View>
                  <Switch
                    accessibilityLabel="Reminder"
                    value={habit.reminderEnabled}
                    onValueChange={toggleReminder}
                  />
                </View>
                {habit.reminderEnabled && (
                  <Button
                    label="Edit reminder time"
                    variant="ghost"
                    size="sm"
                    onPress={() => setEditing(true)}
                    style={{ marginTop: spacing.sm }}
                  />
                )}
              </Card>
            </View>
          </>
        )}

        {/* Management */}
        <View style={styles.manage}>
          <Button
            label="Edit habit"
            variant="secondary"
            icon="create-outline"
            onPress={() => setEditing(true)}
          />
          {!habit.archived && !pause && !quitting && (
            <Button
              label="Pause…"
              variant="secondary"
              icon="pause-outline"
              onPress={() => setPausing(true)}
            />
          )}
          <View style={styles.manageRow}>
            <View style={{ flex: 1 }}>
              {habit.archived ? (
                <Button
                  label="Restore"
                  variant="secondary"
                  size="md"
                  onPress={() => {
                    haptic.light();
                    void unarchive(habit.id);
                  }}
                />
              ) : (
                <Button label="Archive" variant="ghost" size="md" onPress={confirmArchive} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Delete" variant="danger" size="md" onPress={confirmDelete} />
            </View>
          </View>
        </View>

        <HabitComposer visible={editing} habit={habit} onClose={() => setEditing(false)} />
        <HabitPauseSheet
          visible={pausing}
          title={`Pause ${habit.name}`}
          onClose={() => setPausing(false)}
          onConfirm={(from, until, reason) => void pauseHabit(habit.id, from, until, reason)}
        />
        <HabitDaySheet
          habit={openDay ? habit : null}
          date={openDay}
          onClose={() => setOpenDay(null)}
          onSkip={() => {
            setSkipDay(openDay);
            setOpenDay(null);
          }}
          onMeasure={() => {
            setAmountDay(openDay);
            setOpenDay(null);
          }}
        />
        <HabitSkipSheet
          habit={skipDay ? habit : null}
          date={skipDay ?? today}
          onClose={() => setSkipDay(null)}
        />
        <HabitAmountSheet
          habit={amountDay ? habit : null}
          date={amountDay ?? today}
          onClose={() => setAmountDay(null)}
        />
      </View>
    </SheetOrModal>
  );
}

/**
 * The last 30 days in the habit's own terms: periods met, out of the periods
 * its schedule called for, with the range the record supports once there is
 * enough of it. Null before the habit has had a scheduled day.
 */
function recentRecord(habit: Habit, today: string): { headline: string; lines: string[] } | null {
  const rollUp = buildHabitRollUp(habit, 30, today);
  const periods = rollUp.periods.length;
  if (periods === 0) return null;
  const met = rollUp.periods.filter((p) => p.credited >= p.planned).length;
  const unit = isSpanCadence(habit.cadence) ? streakUnits(habit) : 'scheduled days';
  const finding = buildHabitFindings([{ ...habit, archived: false }], 30, today)[0];
  const lines: string[] = [];
  if (finding?.ready) {
    // A multi-count habit's rate is in times, not days; say both.
    if (habit.targetPerPeriod > 1 && finding.statement) lines.push(finding.statement);
    if (finding.precision) lines.push(finding.precision);
  } else if (finding) {
    lines.push(`A range needs ${finding.needed} ${unit}; ${periods} so far.`);
  }
  const paused = pausedDaysBetween(habit, addDays(today, -29), today);
  if (paused > 0) {
    lines.push(`Paused for ${paused} day${paused === 1 ? '' : 's'}; those are left out.`);
  }
  return { headline: `${met} of ${periods} ${unit}`, lines };
}

/**
 * The middle of the screen for a habit being broken: the counter, the slip
 * button, the record, and the honest caveat that the count is only as good
 * as what was recorded.
 */
function QuitBody({
  habit,
  accent,
  onDayPress,
}: {
  habit: Habit;
  accent: string;
  onDayPress: (date: string) => void;
}) {
  const theme = useTheme();
  const logSlip = useHabitsStore((s) => s.logSlip);
  const removeSlip = useHabitsStore((s) => s.removeSlip);
  const today = todayISO();
  const run = quitRun(habit, today);
  const month = slipsWithin(habit, 30, today);
  const allowance = habit.allowance ?? 0;
  const slips = slipsOn(habit, today);
  return (
    <>
      <Card padding={20} style={styles.progressCard}>
        <View style={styles.quitCount}>
          <Text variant="display">{run.days}</Text>
          <Text variant="caption" color="textMuted" center>
            {run.since && run.days === 0
              ? 'starting again today'
              : `${run.days === 1 ? 'day' : 'days'} since ${
                  run.since ? (allowance > 0 ? 'going over' : 'a recorded slip') : 'you started'
                }`}
          </Text>
        </View>
        <Text variant="body" color="textSecondary" center>
          {slips === 0
            ? 'None recorded today.'
            : `${slipsWord(slips)} today${allowance > 0 ? ` · ${allowance} allowed` : ''}.`}
        </Text>
        <View style={styles.controls}>
          <IconButton
            icon="remove"
            tone="soft"
            onPress={() => void removeSlip(habit.id, today)}
            disabled={slips === 0}
            accessibilityLabel="Take a slip off today"
          />
          <Button
            label="Record a slip"
            icon="add"
            variant="secondary"
            fullWidth={false}
            size="md"
            onPress={() => void logSlip(habit.id, today)}
          />
        </View>
      </Card>

      <View style={styles.statRow}>
        <Stat
          label="Longest"
          value={`${run.best}d`}
          icon="trophy-outline"
          tone={theme.colors.warning}
        />
        {/* Out of the days in the window it has existed for, as the rates are. */}
        <Stat
          label={`Clear · ${month.days}d`}
          value={`${month.days - month.overDays}/${month.days}`}
          icon="leaf-outline"
          tone={accent}
        />
        <Stat
          label={`Slips · ${month.days}d`}
          value={`${month.slips}`}
          icon="alert-circle-outline"
          tone={theme.colors.info}
        />
      </View>

      <View style={styles.graceNote}>
        <Ionicons name="leaf-outline" size={13} color={theme.colors.textMuted} />
        <Text variant="caption" color="textMuted" style={{ flex: 1 }}>
          A day with nothing recorded counts as clear, so the count is as good as the record.
          Nothing here is due, so it stays out of your daily count and rates.
        </Text>
      </View>

      <View style={styles.section}>
        <Text variant="label" color="textMuted" style={styles.sectionLabel}>
          Slip history
        </Text>
        <Card padding={16}>
          <HabitHeatmap habit={habit} onDayPress={onDayPress} />
        </Card>
      </View>

      <HabitNotesList habit={habit} onOpenDay={onDayPress} />
    </>
  );
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "week", "month", "stretch". */
function spanNoun(habit: Habit): string {
  if (habit.cadence === 'perMonth') return 'month';
  return habit.cadence === 'perDays' ? 'stretch' : 'week';
}

function Stat({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone: string;
}) {
  return (
    <Card padding={12} style={styles.stat}>
      <View style={[styles.statIcon, { backgroundColor: tone + '1A' }]}>
        <Ionicons name={icon} size={15} color={tone} />
      </View>
      <Text variant="subheading">{value}</Text>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  gone: { padding: spacing['3xl'] },
  identity: {
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  description: { maxWidth: 300, marginTop: spacing.xs },
  progressCard: { alignItems: 'center', gap: spacing.xl },
  quitCount: { alignItems: 'center', gap: spacing['2xs'] },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing['md+'] },
  statRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  recentCard: { marginTop: spacing.md, gap: spacing.xs },
  pauseBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    alignSelf: 'stretch',
    marginTop: spacing.sm,
  },
  recentLine: { lineHeight: 18 },
  graceNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  stat: { flex: 1, gap: spacing.xs, alignItems: 'flex-start' },
  statIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing['2xs'],
  },
  section: { marginTop: spacing['2xl'], gap: spacing['sm+'] },
  sectionLabel: { marginLeft: spacing.xs },
  reminderRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  reminderIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manage: { marginTop: spacing['3xl'], gap: spacing['sm+'] },
  manageRow: { flexDirection: 'row', gap: spacing['sm+'] },
});
