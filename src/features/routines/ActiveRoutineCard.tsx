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
import { useTheme } from '@/hooks/useTheme';
import {
  nextStep,
  routineProgress,
  selectActiveRoutineNow,
  useRoutinesStore,
} from '@/store/routinesStore';
import { formatClock, todayISO } from '@/utils';

interface ActiveRoutineCardProps {
  onOpen: (routineId: string) => void;
  onBuild: () => void;
  /** When true, renders nothing when there's no matching routine (default: false). */
  hideWhenEmpty?: boolean;
}

/**
 * Surfaces the routine that fits the current context (morning / workday /
 * evening / weekend). If the user has one, it shows live progress and a way to
 * jump into the execution flow; otherwise it gently invites building one.
 */
export function ActiveRoutineCard({ onOpen, onBuild, hideWhenEmpty }: ActiveRoutineCardProps) {
  const theme = useTheme();
  const routine = useRoutinesStore(selectActiveRoutineNow);
  const skipToday = useRoutinesStore((s) => s.skipToday);
  const toggleStep = useRoutinesStore((s) => s.toggleStep);
  const [expanded, setExpanded] = useState(false);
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

  return (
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
        {!complete && !skipped && (
          <Pressable onPress={() => skipToday(routine.id)} hitSlop={8} style={styles.skipBtn}>
            <Ionicons name="play-skip-forward-outline" size={18} color={theme.colors.textMuted} />
          </Pressable>
        )}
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
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headText: { flex: 1, gap: 2 },
  icon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  progress: { marginTop: 14 },
  next: { marginTop: 10 },
  skipBtn: { padding: 4 },
  steps: { marginTop: 12, gap: 2 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  stepDone: { textDecorationLine: 'line-through' },
  emptyRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  buildBtn: { marginTop: 14, alignSelf: 'flex-start' },
});
