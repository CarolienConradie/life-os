import { Ionicons } from '@expo/vector-icons';
import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Checkbox } from '@/components/Checkbox';
import { ProgressBar } from '@/components/ProgressBar';
import { Text } from '@/components/Text';
import { useRoutineTypeMeta } from '@/hooks/useRoutineTypeMeta';
import { useTheme } from '@/hooks/useTheme';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function formatDays(days: number[]): string {
  if (days.length === 0) return 'Every day';
  return [...days]
    .sort((a, b) => (a === 0 ? 7 : a) - (b === 0 ? 7 : b))
    .map((d) => DAY_LABELS[d])
    .join(' · ');
}
import {
  hasEssentialSubset,
  routineProgress,
  routineTotalMinutes,
  startedTimeToday,
} from '@/store/routinesStore';
import type { Routine } from '@/types';
import { formatClock, todayISO } from '@/utils';

interface RoutineCardProps {
  routine: Routine;
  onToggleStep: (stepId: string) => void;
  /** Toggle a single step's skipped state. */
  onSkipStep?: (stepId: string) => void;
  /** Toggle "essentials only" (Lite) mode. */
  onToggleEssentials?: () => void;
  /** Name of the linked Plan-B routine, if any. */
  backupName?: string;
  /** Swap to the linked Plan-B routine. */
  onSwapBackup?: () => void;
  onOpen?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onSkip?: () => void;
  /** Collapse to the header + progress bar, hiding the step list and footer.
   *  Turns the screen into a scannable index instead of a wall of steps. */
  compact?: boolean;
}

function RoutineCardImpl({
  routine,
  onToggleStep,
  onSkipStep,
  onToggleEssentials,
  backupName,
  onSwapBackup,
  onOpen,
  onEdit,
  onDelete,
  onSkip,
  compact = false,
}: RoutineCardProps) {
  const theme = useTheme();
  const meta = useRoutineTypeMeta(routine.type);
  const accent = meta.color;
  const progress = routineProgress(routine);
  const completed = routine.completedStepIds.length;
  const skipped = routine.skippedOn === todayISO();
  const totalMinutes = routineTotalMinutes(routine);
  const startedTime = startedTimeToday(routine);
  const nonEssential = routine.steps.filter((s) => !s.essential);
  const inLite =
    hasEssentialSubset(routine) &&
    nonEssential.every((s) => (routine.skippedStepIds ?? []).includes(s.id));

  return (
    <Card padding={compact ? 12 : 18}>
      <Pressable onPress={onOpen}>
        <View style={styles.header}>
          <View style={[styles.timeIcon, { backgroundColor: accent + '22' }]}>
            <Ionicons name={meta.icon as keyof typeof Ionicons.glyphMap} size={18} color={accent} />
          </View>
          <View style={styles.headTitles}>
            <Text variant="bodyStrong">{routine.name}</Text>
            <Text variant="caption" color="textMuted">
              {meta.label} ·{' '}
              {skipped ? 'Skipped today' : `${completed}/${routine.steps.length} done`}
              {totalMinutes > 0 ? ` · ~${totalMinutes}m` : ''}
            </Text>
            <Text variant="caption" color="textFaint">
              {startedTime ? `Started ${formatClock(startedTime)} · ` : ''}
              {formatDays(routine.days ?? [])}
            </Text>
          </View>
          <View style={styles.actions}>
            {onSkip && !skipped && (
              <Pressable
                onPress={onSkip}
                hitSlop={8}
                style={styles.actionBtn}
                accessibilityRole="button"
                accessibilityLabel={`Skip ${routine.name} today`}
              >
                <Ionicons
                  name="play-skip-forward-outline"
                  size={16}
                  color={theme.colors.textMuted}
                />
              </Pressable>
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
          <ProgressBar progress={progress} color={progress >= 1 ? theme.colors.success : accent} />
        </View>
      </Pressable>

      {compact ? null : (
        <View style={styles.steps}>
          {routine.steps.map((step) => {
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
                  />
                )}
                {step.essential && <Ionicons name="star" size={11} color={theme.colors.warning} />}
                <Text
                  variant="body"
                  style={[
                    styles.stepTitle,
                    (done || stepSkipped) && {
                      color: theme.colors.textFaint,
                      textDecorationLine: done ? 'line-through' : 'none',
                    },
                  ]}
                  numberOfLines={1}
                >
                  {step.title}
                </Text>
                {step.timeBlock ? (
                  <Text variant="caption" color="textFaint">
                    {formatClock(step.timeBlock)}
                  </Text>
                ) : null}
                {onSkipStep && !done && !stepSkipped && (
                  <Pressable
                    onPress={() => onSkipStep(step.id)}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`Skip ${step.title}`}
                    style={styles.stepSkipBtn}
                  >
                    <Ionicons
                      name="play-skip-forward-outline"
                      size={15}
                      color={theme.colors.textFaint}
                    />
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      )}

      {compact ? null : (onToggleEssentials && hasEssentialSubset(routine)) ||
        (backupName && onSwapBackup) ? (
        <View style={styles.controlRow}>
          {onToggleEssentials && hasEssentialSubset(routine) && (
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
          {backupName && onSwapBackup && (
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
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actions: { flexDirection: 'row', gap: 4 },
  actionBtn: { padding: 4 },
  timeIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headTitles: { flex: 1, gap: 2 },
  progress: { marginTop: 14 },
  steps: { marginTop: 12, gap: 2 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7 },
  stepTitle: { flex: 1 },
  stepSkipBtn: { padding: 4 },
  controlRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  skipDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export const RoutineCard = memo(RoutineCardImpl);
