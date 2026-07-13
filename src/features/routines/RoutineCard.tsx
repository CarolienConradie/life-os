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
import { routineProgress } from '@/store/routinesStore';
import type { Routine } from '@/types';
import { formatClock, todayISO } from '@/utils';

interface RoutineCardProps {
  routine: Routine;
  onToggleStep: (stepId: string) => void;
  onOpen?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onSkip?: () => void;
}

function RoutineCardImpl({
  routine,
  onToggleStep,
  onOpen,
  onEdit,
  onDelete,
  onSkip,
}: RoutineCardProps) {
  const theme = useTheme();
  const meta = useRoutineTypeMeta(routine.type);
  const accent = meta.color;
  const progress = routineProgress(routine);
  const completed = routine.completedStepIds.length;
  const skipped = routine.skippedOn === todayISO();

  return (
    <Card padding={18}>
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
            </Text>
            <Text variant="caption" color="textFaint">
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

      <View style={styles.steps}>
        {routine.steps.map((step) => {
          const done = routine.completedStepIds.includes(step.id);
          return (
            <View key={step.id} style={styles.step}>
              <Checkbox
                size={22}
                checked={done}
                onToggle={() => onToggleStep(step.id)}
                color={accent}
              />
              <Text
                variant="body"
                style={[
                  styles.stepTitle,
                  done && { color: theme.colors.textFaint, textDecorationLine: 'line-through' },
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
            </View>
          );
        })}
      </View>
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
});

export const RoutineCard = memo(RoutineCardImpl);
