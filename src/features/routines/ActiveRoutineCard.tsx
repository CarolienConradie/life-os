import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ProgressBar } from '@/components/ProgressBar';
import { Text } from '@/components/Text';
import {
  activeRoutineType,
  fallbackRoutineTypeMeta,
  ROUTINE_TYPE_BY_ID,
} from '@/constants/routines';
import { radius, spacing } from '@/constants/theme';
import { RoutinePickerSheet } from '@/features/routines/RoutinePickerSheet';
import { useTheme } from '@/hooks/useTheme';
import {
  nextStep,
  routineAppliesToday,
  routineProgress,
  selectActiveRoutineNow,
  selectActiveRoutines,
  useRoutinesStore,
} from '@/store/routinesStore';
import type { Routine } from '@/types';
import { formatClock, todayISO } from '@/utils';

interface ActiveRoutineCardProps {
  onOpen: (routineId: string) => void;
  onBuild: () => void;
  /** When true, renders nothing when there's no matching routine (default: false). */
  hideWhenEmpty?: boolean;
}

/**
 * Surfaces the ONE routine that fits the current context (morning / workday /
 * evening / weekend). If the user has one, it shows live progress and a way to
 * jump into the execution flow; otherwise it gently invites building one.
 * Skipping is explicit: "Skip today" logs the skip (persisted in History) and
 * "Undo" reverses it. "Different routine" opens a picker of the user's other
 * routines for today.
 */
export function ActiveRoutineCard({ onOpen, onBuild, hideWhenEmpty }: ActiveRoutineCardProps) {
  const theme = useTheme();
  const routine = useRoutinesStore(selectActiveRoutineNow);
  const routines = useRoutinesStore(selectActiveRoutines);
  const skipToday = useRoutinesStore((s) => s.skipToday);
  const resetCompletion = useRoutinesStore((s) => s.resetCompletion);
  const toggleStep = useRoutinesStore((s) => s.toggleStep);
  const [expanded, setExpanded] = useState(false);
  const [pickerFor, setPickerFor] = useState<Routine | null>(null);
  const type = activeRoutineType();
  const meta = ROUTINE_TYPE_BY_ID[type] ?? fallbackRoutineTypeMeta(type);

  if (!routine && hideWhenEmpty) return null;
  if (!routine) {
    return (
      <Card tone="muted" padding={16}>
        <View style={styles.emptyRow}>
          <View style={[styles.icon, { backgroundColor: theme.colors.backgroundDim }]}>
            <Ionicons
              name={meta.icon as keyof typeof Ionicons.glyphMap}
              size={18}
              color={theme.colors.textMuted}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">No {meta.label.toLowerCase()} routine yet</Text>
            <Text variant="caption" color="textMuted">
              Build one to guide your {meta.window.toLowerCase()}.
            </Text>
          </View>
        </View>
        <Button
          label="Build routine"
          variant="secondary"
          size="sm"
          icon="add"
          onPress={onBuild}
          style={styles.buildBtn}
        />
      </Card>
    );
  }

  const accent = meta.color;
  const progress = routineProgress(routine);
  const done = routine.completedStepIds.length;
  const total = routine.steps.length;
  const upNext = nextStep(routine);
  const complete = !upNext;
  const skipped = routine.skippedOn === todayISO();
  const alternatives = routines.filter(
    (r) => r.id !== routine.id && r.steps.length > 0 && routineAppliesToday(r),
  );

  return (
    <>
      <Card onPress={() => onOpen(routine.id)} padding={18}>
        <View style={styles.head}>
          <View style={[styles.icon, { backgroundColor: accent + '22' }]}>
            <Ionicons name={meta.icon as keyof typeof Ionicons.glyphMap} size={20} color={accent} />
          </View>
          <View style={styles.headText}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {routine.name}
            </Text>
            <Text variant="caption" color="textMuted">
              {meta.label} routine · {skipped ? 'Skipped' : `${done}/${total}`}
            </Text>
          </View>
          <Pressable
            onPress={() => setExpanded((v) => !v)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={expanded ? 'Collapse routine steps' : 'Show routine steps'}
            style={styles.skipBtn}
          >
            <Ionicons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={theme.colors.textMuted}
            />
          </Pressable>
          <Ionicons
            name={skipped ? 'remove-circle-outline' : complete ? 'checkmark-circle' : 'play-circle'}
            size={28}
            color={skipped ? theme.colors.textMuted : complete ? theme.colors.success : accent}
          />
        </View>

        <View style={styles.progress}>
          <ProgressBar
            progress={progress}
            color={skipped ? theme.colors.textFaint : complete ? theme.colors.success : accent}
          />
        </View>

        {/* Collapsed: just where you are. Expanded: the whole run, tickable in
            place so a step can be logged without opening the player. */}
        {expanded ? (
          <View style={styles.steps}>
            {routine.steps.map((step) => {
              const stepDone = routine.completedStepIds.includes(step.id);
              return (
                <Pressable
                  key={step.id}
                  onPress={() => toggleStep(routine.id, step.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: stepDone }}
                  aria-checked={stepDone}
                  accessibilityLabel={step.title}
                  style={({ pressed }) => [
                    styles.stepRow,
                    pressed && { opacity: theme.interaction.pressedOpacity },
                  ]}
                >
                  <Ionicons
                    name={stepDone ? 'checkmark-circle' : 'ellipse-outline'}
                    size={20}
                    color={stepDone ? accent : theme.colors.textFaint}
                  />
                  <Text
                    variant="body"
                    color={stepDone ? 'textMuted' : 'text'}
                    numberOfLines={1}
                    style={[{ flex: 1 }, stepDone && styles.stepDone]}
                  >
                    {step.title}
                  </Text>
                  {step.timeBlock && (
                    <Text variant="caption" color="textFaint">
                      {formatClock(step.timeBlock)}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        ) : (
          <Text
            variant="caption"
            color={skipped ? 'textMuted' : complete ? 'success' : 'textSecondary'}
            style={styles.next}
          >
            {skipped
              ? 'Skipped for today'
              : complete
                ? 'All steps complete'
                : `Next: ${upNext.title}${upNext.timeBlock ? ` · ${formatClock(upNext.timeBlock)}` : ''}`}
          </Text>
        )}

        <View style={styles.actions}>
          {skipped ? (
            <ActionPill
              icon="refresh"
              label="Undo"
              onPress={() => void resetCompletion(routine.id)}
            />
          ) : !complete ? (
            <ActionPill
              icon="play-skip-forward-outline"
              label="Skip today"
              onPress={() => void skipToday(routine.id)}
            />
          ) : null}
          <ActionPill
            icon="swap-horizontal"
            label="Different routine"
            onPress={() => setPickerFor(routine)}
          />
        </View>
      </Card>

      <RoutinePickerSheet
        visible={pickerFor !== null}
        title={pickerFor ? `Instead of ${pickerFor.name}` : 'Different routine'}
        routines={alternatives}
        onPick={(r) => {
          setPickerFor(null);
          onOpen(r.id);
        }}
        onClose={() => setPickerFor(null)}
      />
    </>
  );
}

function ActionPill({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.pill,
        { borderColor: theme.colors.border },
        pressed && { opacity: theme.interaction.pressedOpacity },
      ]}
    >
      <Ionicons name={icon} size={12} color={theme.colors.textMuted} />
      <Text variant="caption" color="textSecondary">
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headText: { flex: 1, gap: spacing['2xs'] },
  icon: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progress: { marginTop: spacing['md+'] },
  next: { marginTop: spacing['sm+'] },
  skipBtn: { padding: spacing.xs },
  steps: { marginTop: spacing.md, gap: spacing['2xs'] },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'], minHeight: 44 },
  stepDone: { textDecorationLine: 'line-through' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing['sm+'],
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  emptyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  buildBtn: { marginTop: spacing['md+'], alignSelf: 'flex-start' },
});
