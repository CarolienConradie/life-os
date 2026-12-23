import Ionicons from '@expo/vector-icons/Ionicons';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { HabitIcon } from '@/components/HabitIcon';
import { IconButton } from '@/components/IconButton';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { SKIP_REASON_LABEL } from '@/constants/skipReasons';
import { radius, spacing } from '@/constants/theme';
import { RoutineRunCard } from '@/features/analytics/RoutineRunCard';
import type { ForestRow } from '@/features/analytics/viz/ForestPlot';
import { StepExtras } from '@/features/routines/StepExtras';
import { useKept } from '@/hooks/useKept';
import { useRoutineTypeMeta } from '@/hooks/useRoutineTypeMeta';
import { useSheetRoute } from '@/hooks/useSheetRoute';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useHabitsStore } from '@/store/habitsStore';
import { selectRoutineById, useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useToday } from '@/store/todayStore';
import {
  addDays,
  buildRoutineFindings,
  buildRoutineRuns,
  describePlan,
  describeReminder,
  type Finding,
  formatClock,
  routineDaysLabel,
  routineLengthMinutes,
  type RoutineOutcome,
  routinePlan,
  routineScheduleLabel,
  stepLabel,
  stepRates,
  stepTimes,
  waitingLabel,
} from '@/utils';
import { runMinutesLabel } from '@/utils/routineFinish';
import { routineRunLog, routinesFor, type RunLogRow } from '@/utils/routineRunLog';

type DetailRoute = RouteProp<AppStackParamList, 'RoutineDetail'>;
type Nav = NativeStackNavigationProp<AppStackParamList>;

/** Analytics' default window, so the page and Analytics give one answer. */
const WINDOW_DAYS = 28;

/**
 * One routine's page: its plan, its last four weeks as Analytics reads them,
 * and its last runs one by one.
 *
 * Nothing here counts for itself. The strip and the findings are Analytics'
 * own — `buildRoutineRuns`, `buildRoutineFindings`, their gates and their
 * wording — so a routine can't read one way here and another there; and like
 * the habit page, it is rates with their ranges, never a score or a streak.
 */
export function RoutineDetailScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const { visible, close } = useSheetRoute();
  const route = useRoute<DetailRoute>();
  const today = useToday();
  const routine = useKept(useRoutinesStore(selectRoutineById(route.params.routineId)), close);
  const routines = useRoutinesStore((s) => s.routines);
  const habits = useHabitsStore((s) => s.habits);
  const meta = useRoutineTypeMeta(routine?.type);
  const oneMessage = useSettingsStore((s) => s.reminders.daily);

  const window = useMemo(() => {
    if (!routine) return null;
    const involved = routinesFor(routine, routines);
    const run = buildRoutineRuns(involved, WINDOW_DAYS, today).find(
      (r) => r.routine.id === routine.id,
    );
    if (!run) return null;
    return {
      run,
      findings: buildRoutineFindings(involved, WINDOW_DAYS, today).filter((f) =>
        f.id.endsWith(routine.id),
      ),
    };
  }, [routine, routines, today]);
  const log = useMemo(
    () => (routine ? routineRunLog(routine, routines, today) : []),
    [routine, routines, today],
  );

  if (!routine) {
    return (
      <SheetOrModal visible={visible} onClose={close} title="Routine">
        <Text variant="body" color="textMuted" center style={styles.gone}>
          This routine is no longer available.
        </Text>
      </SheetOrModal>
    );
  }

  const accent = meta.color;
  const length = routineLengthMinutes(routine);
  const essentials = routine.steps.filter((s) => s.essential);
  const essentialMinutes = essentials.reduce((t, s) => t + (s.durationMinutes ?? 0), 0);
  const backup = routine.backupRoutineId
    ? routines.find((r) => r.id === routine.backupRoutineId)
    : undefined;
  const habitsById = new Map(habits.map((h) => [h.id, h]));
  const plan = routinePlan(routine);
  const planText = routine.onDemand
    ? 'Runs when you choose it, or as a Plan B'
    : (describePlan(plan) ?? 'No time of its own');
  // Where the time comes from, when the routine doesn't set one itself.
  const planFrom =
    plan.from === 'steps'
      ? ' · from its steps'
      : plan.from === 'type'
        ? ` · the usual ${meta.label.toLowerCase()} time`
        : '';
  const rates = window ? stepRates(window.run) : [];

  return (
    <SheetOrModal
      visible={visible}
      onClose={close}
      title={routine.name}
      scroll
      headerRight={
        <IconButton
          icon="create-outline"
          tone="soft"
          size={18}
          onPress={() => navigation.navigate('RoutineBuilder', { routineId: routine.id })}
          accessibilityLabel={`Edit ${routine.name}`}
        />
      }
    >
      <View style={styles.page}>
        {/* The plan */}
        <View style={styles.identity}>
          <View style={[styles.icon, { backgroundColor: accent + '22' }]}>
            <Ionicons name={meta.icon as keyof typeof Ionicons.glyphMap} size={24} color={accent} />
          </View>
          <Text variant="caption" color="textMuted" center>
            {[meta.label, routineScheduleLabel(routine), length > 0 && `~${length} min`]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <Text variant="caption" color="textMuted" center>
            {planText}
            {planFrom}
          </Text>
          {!routine.onDemand && plan.start && (
            <Text variant="caption" color="textMuted" center>
              Reminder:{' '}
              {oneMessage && routine.reminder?.enabled !== false
                ? 'in your daily message'
                : describeReminder(routine.reminder)}
            </Text>
          )}
          {backup && (
            <Text variant="caption" color="textMuted" center>
              Plan B: {backup.name}
            </Text>
          )}
        </View>

        <Button
          label="Open"
          icon="play"
          onPress={() => navigation.navigate('RoutinePlayer', { routineId: routine.id })}
          style={styles.open}
        />

        <View style={styles.section}>
          <Text variant="label" color="textMuted" style={styles.sectionLabel}>
            Steps
            {essentials.length > 0 && essentials.length < routine.steps.length
              ? ` · essentials ${essentialMinutes > 0 ? `${essentialMinutes} min` : essentials.length}`
              : ''}
          </Text>
          <Card padding={4}>
            {routine.steps.map((step, i) => {
              const habit = step.habit ? habitsById.get(step.habit.id) : undefined;
              return (
                <View
                  key={step.id}
                  style={[
                    styles.stepRow,
                    i > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: theme.colors.border,
                    },
                  ]}
                >
                  <Text variant="caption" color="textMuted" style={styles.stepIndex}>
                    {i + 1}
                  </Text>
                  <View style={styles.stepBody}>
                    <View style={styles.stepTitle}>
                      {step.essential && (
                        <Ionicons
                          name="star"
                          size={12}
                          color={accent}
                          accessibilityLabel="Essential"
                        />
                      )}
                      <Text variant="body" numberOfLines={2} style={styles.flex}>
                        {stepLabel(step)}
                      </Text>
                    </View>
                    {(habit || step.timeBlock || step.optional || step.days?.length) && (
                      <View style={styles.stepMeta}>
                        {step.optional && (
                          <Text variant="caption" color="textMuted">
                            Optional
                          </Text>
                        )}
                        {step.days?.length ? (
                          <Text variant="caption" color="textMuted">
                            {routineDaysLabel(step.days)} only
                          </Text>
                        ) : null}
                        {step.timeBlock && (
                          <Text variant="caption" color="textMuted">
                            {formatClock(step.timeBlock)}
                          </Text>
                        )}
                        {habit && (
                          <View style={styles.stepTitle}>
                            <HabitIcon icon={habit.icon} size={12} color={theme.colors.textMuted} />
                            <Text variant="caption" color="textMuted" numberOfLines={1}>
                              Counts toward {habit.name}
                            </Text>
                          </View>
                        )}
                      </View>
                    )}
                    <StepExtras step={step} />
                  </View>
                  <Text variant="caption" color="textMuted">
                    {step.durationMinutes ? `${step.durationMinutes} min` : '–'}
                  </Text>
                </View>
              );
            })}
          </Card>
        </View>

        {/* The last four weeks, as Analytics reads them. */}
        {routine.onDemand && (
          // A run rate needs days it was due, and an on-demand routine has none:
          // the record is the runs themselves, below.
          <Text variant="caption" color="textMuted" style={styles.onDemandNote}>
            No days of its own, so no run rate: its runs, chosen or standing in, are below.
          </Text>
        )}

        {window && !routine.onDemand && (
          <View style={styles.section}>
            <RoutineRunCard
              name="Last 4 weeks"
              days={window.run.days}
              findings={window.findings}
              stepRates={rates.some((f) => f.n > 0) ? stepRows(rates) : []}
              steps={stepTimes(window.run).map((st) => ({
                key: st.stepId,
                label: st.title,
                planned: st.planned,
                usual: st.usual,
              }))}
            />
          </View>
        )}

        <View style={styles.section}>
          <Text variant="label" color="textMuted" style={styles.sectionLabel}>
            Last runs
          </Text>
          <Card padding={4}>
            {log.length === 0 ? (
              <Text variant="body" color="textMuted" style={styles.empty}>
                {routine.onDemand
                  ? 'Not run yet: open it when you need it, or make it a routine’s Plan B.'
                  : 'Nothing yet: its days start counting from when it was made.'}
              </Text>
            ) : (
              log.map((row, i) => <RunRow key={row.date} row={row} today={today} divider={i > 0} />)
            )}
          </Card>
        </View>
      </View>
    </SheetOrModal>
  );
}

/** "Today", "Yesterday", "Tue 13 Oct". */
function runDayLabel(date: string, today: string): string {
  if (date === today) return 'Today';
  if (date === addDays(today, -1)) return 'Yesterday';
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/** What became of the day, in the words the rest of the app uses. */
function runHeadline(row: RunLogRow): string {
  switch (row.outcome) {
    case 'finished':
      return row.minutes ? `Done in ${runMinutesLabel(row.minutes)}` : 'Done';
    case 'started':
      return row.stoppedAtStep ? `Stopped at step ${row.stoppedAtStep}` : 'Begun, not finished';
    case 'skipped':
      return 'Skipped';
    case 'replaced':
      return `${row.substituteName ?? 'Another routine'} instead`;
    case 'pending':
      return 'Not yet today';
    default:
      return 'Nothing recorded';
  }
}

function runDetail(row: RunLogRow): string {
  return [
    row.standingInForName && `In place of ${row.standingInForName}`,
    row.startedTime &&
      `Started ${formatClock(row.startedTime)}${
        row.plannedTime && row.plannedTime !== row.startedTime
          ? ` (planned ${formatClock(row.plannedTime)})`
          : ''
      }`,
    row.setAside.length > 0 && `Set aside: ${row.setAside.join(', ')}`,
    row.skipNote?.reason && SKIP_REASON_LABEL[row.skipNote.reason],
    row.skipNote?.note && `“${row.skipNote.note}”`,
  ]
    .filter(Boolean)
    .join(' · ');
}

function RunRow({ row, today, divider }: { row: RunLogRow; today: string; divider: boolean }) {
  const theme = useTheme();
  const detail = runDetail(row);
  return (
    <View
      style={[
        styles.runRow,
        divider && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.colors.border,
        },
      ]}
    >
      <View style={[styles.dot, dotStyle(row.outcome, theme.colors)]} />
      <Text variant="caption" color="textMuted" style={styles.runDay}>
        {runDayLabel(row.date, today)}
      </Text>
      <View style={styles.flex}>
        <Text variant="body" color={row.outcome === 'untouched' ? 'textMuted' : 'text'}>
          {runHeadline(row)}
        </Text>
        {detail ? (
          <Text variant="caption" color="textMuted">
            {detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** The strip's weights, so a row and its cell read alike: one hue, filled by
 *  how much of the day the routine took up — never green and red. */
function dotStyle(
  outcome: RoutineOutcome,
  colors: { accent: string; textFaint: string; border: string },
) {
  switch (outcome) {
    case 'finished':
      return { backgroundColor: colors.accent };
    case 'started':
      return { backgroundColor: colors.accent, opacity: 0.5 };
    case 'replaced':
      return { borderWidth: 1, borderColor: colors.accent };
    case 'skipped':
      return { backgroundColor: colors.textFaint, opacity: 0.45 };
    case 'pending':
      return { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.textFaint };
    default:
      return { backgroundColor: colors.border };
  }
}

/** Each step's done rate as plot rows — the same rows Analytics draws. */
function stepRows(findings: Finding[]): ForestRow[] {
  return findings.map((f) => ({
    key: f.id,
    label: f.title,
    estimate: f.estimate,
    figure: f.ready ? (f.figure ?? '') : `${f.n}/${f.needed}`,
    details: (f.ready ? [f.statement, f.precision, f.detail] : [waitingLabel(f), f.gap]).filter(
      (d): d is string => !!d,
    ),
  }));
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  gone: { padding: spacing['3xl'] },
  identity: {
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  icon: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  open: { marginBottom: spacing.xl },
  section: { marginBottom: spacing.xl, gap: spacing.sm },
  sectionLabel: { marginLeft: spacing.xs },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing['sm+'],
  },
  stepIndex: { width: 16, textAlign: 'center' },
  stepBody: { flex: 1, gap: spacing['2xs'] },
  stepTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  stepMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md },
  runRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing['sm+'],
  },
  dot: { width: 10, height: 10, borderRadius: radius.full, marginTop: 6 },
  runDay: { width: 84, marginTop: 2 },
  flex: { flex: 1 },
  empty: { padding: spacing.md },
  onDemandNote: { marginBottom: spacing.xl, marginHorizontal: spacing.xs },
});
