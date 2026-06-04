import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { Checkbox } from '@/components/Checkbox';
import { ProgressBar } from '@/components/ProgressBar';
import { useTheme } from '@/hooks/useTheme';
import { ROUTINE_TYPE_BY_ID } from '@/constants/routines';
import type { Routine } from '@/types';
import { routineProgress } from '@/store/routinesStore';
import { formatClock } from '@/utils';

interface RoutineCardProps {
  routine: Routine;
  onToggleStep: (stepId: string) => void;
  onOpen?: () => void;
  onEdit?: () => void;
}

export function RoutineCard({ routine, onToggleStep, onOpen, onEdit }: RoutineCardProps) {
  const theme = useTheme();
  const meta = ROUTINE_TYPE_BY_ID[routine.type];
  const accent = meta.color;
  const progress = routineProgress(routine);
  const completed = routine.completedStepIds.length;

  return (
    <Card padding={18}>
      <Pressable onPress={onOpen} onLongPress={onEdit} delayLongPress={350}>
        <View style={styles.header}>
          <View style={[styles.timeIcon, { backgroundColor: accent + '22' }]}>
            <Ionicons name={meta.icon as keyof typeof Ionicons.glyphMap} size={18} color={accent} />
          </View>
          <View style={styles.headTitles}>
            <Text variant="bodyStrong">{routine.name}</Text>
            <Text variant="caption" color="textMuted">
              {meta.label} · {completed}/{routine.steps.length} done
            </Text>
          </View>
          <Text variant="subheading" color={progress >= 1 ? 'success' : 'textMuted'}>
            {Math.round(progress * 100)}%
          </Text>
        </View>

        <View style={styles.progress}>
          <ProgressBar
            progress={progress}
            color={progress >= 1 ? theme.colors.success : accent}
          />
        </View>
      </Pressable>

      <View style={styles.steps}>
        {routine.steps.map((step) => {
          const done = routine.completedStepIds.includes(step.id);
          return (
            <View key={step.id} style={styles.step}>
              <Checkbox size={22} checked={done} onToggle={() => onToggleStep(step.id)} color={accent} />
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
