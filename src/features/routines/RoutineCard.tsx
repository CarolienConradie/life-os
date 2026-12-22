import Ionicons from '@expo/vector-icons/Ionicons';
import React, { memo, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Checkbox } from '@/components/Checkbox';
import { HabitIcon } from '@/components/HabitIcon';
import { ProgressBar } from '@/components/ProgressBar';
import { SkipButton } from '@/components/SkipButton';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useRoutineTypeMeta } from '@/hooks/useRoutineTypeMeta';
import { useTheme } from '@/hooks/useTheme';
import { useHabitsStore } from '@/store/habitsStore';
import {
  hasEssentialSubset,
  isEssentialsOnly,
  routineTotalMinutes,
  startedTimeToday,
} from '@/store/routinesStore';
import type { Routine } from '@/types';
import {
  formatClock,
  type RoutineDayState,
  routineScheduleLabel,
  stepLabel,
  stepsFor,
} from '@/utils';
import { type RunFinish, runFinish, runMinutesLabel } from '@/utils/routineFinish';

/** What the card says the routine is doing today, from its day state. */
function statusLine(day: RoutineDayState, finish: RunFinish | null): string {
  switch (day.status) {
    case 'replaced':
      return `${day.replacedBy?.name ?? 'Another routine'} instead`;
    case 'skipped':
      return 'Skipped today';
    case 'stopped':
      return `Stopped at ${day.handled} of ${day.total}`;
    case 'done':
      return finish ? `Done in ${runMinutesLabel(finish.minutes)}` : 'Done';
    default:
      return `${day.handled}/${day.total} steps`;
  }
}

const UNDO_LABEL: Partial<Record<RoutineDayState['status'], string>> = {
  skipped: 'Undo skip',
  replaced: 'Undo swap',
  stopped: 'Pick back up',
};

interface RoutineCardProps {
  routine: Routine;
  /** Today's state, from `routineDayState` — the same reading every surface takes. */
  day: RoutineDayState;
  onToggleStep: (stepId: string) => void;
  /** Toggle a single step's skipped state. */
  onSkipStep?: (stepId: string) => void;
  /** Toggle "essentials only" (Lite) mode. */
  onToggleEssentials?: () => void;
  /** Name of the linked Plan-B routine, if any. */
  backupName?: string;
  /** Swap to the linked Plan-B routine. */
  onSwapBackup?: () => void;
  /** Withdraw today's skip, swap or stop. */
  onUndoDay?: () => void;
  onOpen?: () => void;
  onEdit?: () => void;
  /** Opens the routine's page — its plan and its last runs — from its name. */
  onOpenDetail?: () => void;
  /** Opens the builder with a copy of this routine, to change before saving. */
  onDuplicate?: () => void;
  onDelete?: () => void;
  onSkip?: () => void;
  /** Collapse to the header + progress bar, hiding the step list and footer.
   *  Turns the screen into a scannable index instead of a wall of steps. */
  compact?: boolean;
}

function RoutineCardImpl({
  routine,
  day,
  onToggleStep,
  onSkipStep,
  onToggleEssentials,
  backupName,
  onSwapBackup,
  onUndoDay,
  onOpen,
  onEdit,
  onOpenDetail,
  onDuplicate,
  onDelete,
  onSkip,
  compact = false,
}: RoutineCardProps) {
  const theme = useTheme();
  const meta = useRoutineTypeMeta(routine.type);
  const habits = useHabitsStore((s) => s.habits);
  const habitsById = useMemo(() => new Map(habits.map((h) => [h.id, h])), [habits]);
  const accent = meta.color;
  const totalMinutes = routineTotalMinutes(routine);
  const startedTime = startedTimeToday(routine);
  const finish = day.status === 'done' ? runFinish(routine) : null;
  const inLite = isEssentialsOnly(routine);
  // Skipped and replaced are decisions about the whole routine: its steps wait
  // on the decision rather than being ticked under it, so they are not offered.
  const standsDown = day.status === 'skipped' || day.status === 'replaced';
  const open = day.status === 'notStarted' || day.status === 'inProgress';
  const progress = standsDown || day.total === 0 ? 0 : day.handled / day.total;
  const barColor =
    day.status === 'done'
      ? theme.colors.success
      : day.status === 'stopped'
        ? theme.colors.textFaint
        : accent;
  const undoLabel = UNDO_LABEL[day.status];
  const showEssentials = open && !!onToggleEssentials && hasEssentialSubset(routine);
  const showBackup = open && !!backupName && !!onSwapBackup;

  return (
    <Card padding={compact ? 12 : 18}>
      <Pressable accessibilityRole="button" onPress={onOpen}>
        <View style={styles.header}>
          <View style={[styles.timeIcon, { backgroundColor: accent + '22' }]}>
            <Ionicons name={meta.icon as keyof typeof Ionicons.glyphMap} size={18} color={accent} />
          </View>
          <View style={styles.headTitles}>
            {onOpenDetail ? (
              // The name opens the routine's page; the rest of the card still
              // opens the player, which is what a tap on a routine is for.
              <Pressable
                onPress={onOpenDetail}
                hitSlop={6}
                accessibilityRole="link"
                accessibilityLabel={`${routine.name}: plan and last runs`}
                style={styles.nameLink}
              >
                <Text variant="bodyStrong" style={styles.nameText}>
                  {routine.name}
                </Text>
                <Ionicons name="chevron-forward" size={14} color={theme.colors.textFaint} />
              </Pressable>
            ) : (
              <Text variant="bodyStrong">{routine.name}</Text>
            )}
            <Text variant="caption" color="textMuted">
              {meta.label} · {statusLine(day, finish)}
              {/* The plan's length beside how long it took would read as two
                  answers to one question. */}
              {totalMinutes > 0 && !finish ? ` · ~${totalMinutes}m` : ''}
            </Text>
            <Text variant="caption" color="textMuted">
              {day.standingInFor ? `Instead of ${day.standingInFor.name} · ` : ''}
              {startedTime && !standsDown ? `Started ${formatClock(startedTime)} · ` : ''}
              {routineScheduleLabel(routine)}
            </Text>
          </View>
          <View style={styles.actions}>
            {onSkip && day.status === 'notStarted' && (
              <SkipButton onSkip={onSkip} label={`Skip ${routine.name} today`} size={28} />
            )}
            {onEdit && (
              <Pressable
                onPress={onEdit}
                hitSlop={8}
                style={styles.actionBtn}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${routine.name}`}
              >
                <Ionicons name="pencil-outline" size={16} color={theme.colors.textMuted} />
              </Pressable>
            )}
            {onDuplicate && (
              <Pressable
                onPress={onDuplicate}
                hitSlop={8}
                style={styles.actionBtn}
                accessibilityRole="button"
                accessibilityLabel={`Duplicate ${routine.name}`}
              >
                <Ionicons name="copy-outline" size={16} color={theme.colors.textMuted} />
              </Pressable>
            )}
            {onDelete && (
              <Pressable
                onPress={onDelete}
                hitSlop={8}
                style={styles.actionBtn}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${routine.name}`}
              >
                <Ionicons name="trash-outline" size={16} color={theme.colors.danger} />
              </Pressable>
            )}
          </View>
        </View>

        <View style={styles.progress}>
          <ProgressBar progress={progress} color={barColor} />
        </View>
      </Pressable>

      {compact || standsDown ? null : (
        <View style={styles.steps}>
          {stepsFor(routine).map((step) => {
            const done = routine.completedStepIds.includes(step.id);
            const stepSkipped = (routine.skippedStepIds ?? []).includes(step.id);
            return (
              <View key={step.id} style={styles.step}>
                {stepSkipped ? (
                  // Skipped: a dashed "paused" control. Tap to un-skip.
                  <Pressable
                    onPress={() => onSkipStep?.(step.id)}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`${step.title} skipped. Tap to undo.`}
                    style={[styles.skipDot, { borderColor: theme.colors.border }]}
                  >
                    <Ionicons name="pause" size={12} color={theme.colors.textMuted} />
                  </Pressable>
                ) : (
                  <Checkbox
                    size={22}
                    checked={done}
                    onToggle={() => onToggleStep(step.id)}
                    color={accent}
                    accessibilityLabel={step.title}
                  />
                )}
                {step.essential && <Ionicons name="star" size={11} color={theme.colors.warning} />}
                {step.habit && habitsById.get(step.habit.id) && (
                  <HabitIcon
                    icon={habitsById.get(step.habit.id)!.icon}
                    size={12}
                    color={theme.colors.textMuted}
                  />
                )}
                <Text
                  variant="body"
                  style={[
                    styles.stepTitle,
                    (done || stepSkipped) && {
                      color: theme.colors.textMuted,
                      textDecorationLine: done ? 'line-through' : 'none',
                    },
                  ]}
                  numberOfLines={1}
                >
                  {stepLabel(step)}
                </Text>
                {step.optional && !done && !stepSkipped ? (
                  <Text variant="caption" color="textMuted">
                    optional
                  </Text>
                ) : null}
                {step.timeBlock ? (
                  <Text variant="caption" color="textMuted">
                    {formatClock(step.timeBlock)}
                  </Text>
                ) : null}
                {onSkipStep && open && !done && !stepSkipped && !step.optional && (
                  <View style={styles.stepSkipBtn}>
                    <SkipButton
                      onSkip={() => onSkipStep(step.id)}
                      label={`Skip ${step.title}`}
                      size={24}
                    />
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}

      {compact ? null : showEssentials || showBackup || (undoLabel && onUndoDay) ? (
        <View style={styles.controlRow}>
          {undoLabel && onUndoDay && (
            <Pressable
              onPress={onUndoDay}
              accessibilityRole="button"
              accessibilityLabel={`${undoLabel}: ${routine.name}`}
              style={[styles.pill, { borderColor: theme.colors.border }]}
            >
              <Ionicons name="arrow-undo-outline" size={12} color={theme.colors.textMuted} />
              <Text variant="caption" color="textSecondary">
                {undoLabel}
              </Text>
            </Pressable>
          )}
          {showEssentials && (
            <Pressable
              onPress={onToggleEssentials}
              accessibilityRole="button"
              accessibilityLabel={inLite ? 'Show all steps' : 'Essentials only'}
              style={[
                styles.pill,
                {
                  borderColor: inLite ? accent : theme.colors.border,
                  backgroundColor: inLite ? accent + '18' : 'transparent',
                },
              ]}
            >
              <Ionicons name="star" size={12} color={inLite ? accent : theme.colors.textMuted} />
              <Text variant="caption" color={inLite ? 'accentDeep' : 'textSecondary'}>
                {inLite ? 'Show all' : 'Essentials'}
              </Text>
            </Pressable>
          )}
          {showBackup && (
            <Pressable
              onPress={onSwapBackup}
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${backupName}`}
              style={[styles.pill, { borderColor: theme.colors.border }]}
            >
              <Ionicons name="swap-horizontal" size={12} color={theme.colors.textMuted} />
              <Text variant="caption" color="textSecondary" numberOfLines={1}>
                {backupName}
              </Text>
            </Pressable>
          )}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.xs },
  nameLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2xs'],
    alignSelf: 'flex-start',
  },
  nameText: { flexShrink: 1 },
  actionBtn: { padding: spacing.xs },
  timeIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headTitles: { flex: 1, gap: spacing['2xs'] },
  progress: { marginTop: spacing['md+'] },
  steps: { marginTop: spacing.md, gap: spacing['2xs'] },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  stepTitle: { flex: 1 },
  stepSkipBtn: { padding: spacing.xs },
  controlRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing['md+'],
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  skipDot: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export const RoutineCard = memo(RoutineCardImpl);
