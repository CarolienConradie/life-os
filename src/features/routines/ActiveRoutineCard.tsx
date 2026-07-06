import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { Button } from '@/components/Button';
import { ProgressBar } from '@/components/ProgressBar';
import { useTheme } from '@/hooks/useTheme';
import { useRoutinesStore, selectActiveRoutineNow, routineProgress, nextStep } from '@/store/routinesStore';
import { ROUTINE_TYPE_BY_ID, activeRoutineType, fallbackRoutineTypeMeta } from '@/constants/routines';
import { formatClock } from '@/utils';

interface ActiveRoutineCardProps {
  onOpen: (routineId: string) => void;
  onBuild: () => void;
}

/**
 * Surfaces the routine that fits the current context (morning / workday /
 * evening / weekend). If the user has one, it shows live progress and a way to
 * jump into the execution flow; otherwise it gently invites building one.
 */
export function ActiveRoutineCard({ onOpen, onBuild }: ActiveRoutineCardProps) {
  const theme = useTheme();
  const routine = useRoutinesStore(selectActiveRoutineNow);
  const type = activeRoutineType();
  const meta = ROUTINE_TYPE_BY_ID[type] ?? fallbackRoutineTypeMeta(type);

  if (!routine) {
    return (
      <Card tone="muted" padding={16}>
        <View style={styles.emptyRow}>
          <View style={[styles.icon, { backgroundColor: theme.colors.backgroundDim }]}>
            <Ionicons name={meta.icon as keyof typeof Ionicons.glyphMap} size={18} color={theme.colors.textMuted} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">No {meta.label.toLowerCase()} routine yet</Text>
            <Text variant="caption" color="textMuted">
              Build one to guide your {meta.window.toLowerCase()}.
            </Text>
          </View>
        </View>
        <Button label="Build routine" variant="secondary" size="sm" icon="add" onPress={onBuild} style={styles.buildBtn} />
      </Card>
    );
  }

  const accent = meta.color;
  const progress = routineProgress(routine);
  const done = routine.completedStepIds.length;
  const total = routine.steps.length;
  const upNext = nextStep(routine);
  const complete = !upNext;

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
            {meta.label} routine · {done}/{total}
          </Text>
        </View>
        <Ionicons
          name={complete ? 'checkmark-circle' : 'play-circle'}
          size={28}
          color={complete ? theme.colors.success : accent}
        />
      </View>

      <View style={styles.progress}>
        <ProgressBar progress={progress} color={complete ? theme.colors.success : accent} />
      </View>

      <Text variant="caption" color={complete ? 'success' : 'textSecondary'} style={styles.next}>
        {complete
          ? 'All steps complete'
          : `Next: ${upNext.title}${upNext.timeBlock ? ` · ${formatClock(upNext.timeBlock)}` : ''}`}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headText: { flex: 1, gap: 2 },
  icon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  progress: { marginTop: 14 },
  next: { marginTop: 10 },
  emptyRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  buildBtn: { marginTop: 14, alignSelf: 'flex-start' },
});
