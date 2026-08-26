import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { ProgressRing } from '@/components/ProgressRing';
import { Text } from '@/components/Text';
import { GOAL_HORIZON_LABEL, GOAL_TYPE_BY_ID } from '@/constants/goals';
import { radius, spacing } from '@/constants/theme';
import { useGoalRollup } from '@/hooks/useGoalProgress';
import { useTheme } from '@/hooks/useTheme';
import { useValuesStore } from '@/store/valuesStore';
import type { Goal } from '@/types';
import { relativeDay } from '@/utils';

export function GoalCard({ goal, onPress }: { goal: Goal; onPress?: () => void }) {
  const theme = useTheme();
  const meta = GOAL_TYPE_BY_ID[goal.type];
  const progress = useGoalRollup(goal);
  const done = goal.status === 'completed';
  const milestonesDone = goal.milestones.filter((m) => m.completed).length;
  const valueName = useValuesStore((s) =>
    goal.valueId ? (s.values.find((v) => v.id === goal.valueId)?.name ?? undefined) : undefined,
  );

  return (
    <Card onPress={onPress} padding={16}>
      <View style={styles.row}>
        <ProgressRing
          progress={progress.overall}
          size={58}
          strokeWidth={6}
          color={done ? theme.colors.success : meta.color}
          label={`${Math.round(progress.overall * 100)}`}
        />
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
              {goal.title}
            </Text>
            {done && <Ionicons name="checkmark-circle" size={18} color={theme.colors.success} />}
          </View>
          <View style={styles.meta}>
            <View style={[styles.typeDot, { backgroundColor: meta.color }]} />
            <Text variant="caption" color="textMuted">
              {meta.label} · {GOAL_HORIZON_LABEL[goal.horizon]}
            </Text>
            {goal.milestones.length > 0 && (
              <Text variant="caption" color="textFaint">
                · {milestonesDone}/{goal.milestones.length}
              </Text>
            )}
            {progress.childCount > 0 && (
              <Text variant="caption" color="textFaint">
                · {progress.childCount} feeding
              </Text>
            )}
          </View>
          {valueName && (
            <View style={styles.targetRow}>
              <Ionicons name="compass-outline" size={12} color={theme.colors.accentDeep} />
              <Text variant="caption" color="accentDeep" numberOfLines={1}>
                {valueName}
              </Text>
            </View>
          )}
          {goal.targetDate && !done && (
            <View style={styles.targetRow}>
              <Ionicons name="flag-outline" size={12} color={theme.colors.textMuted} />
              <Text variant="caption" color="textMuted">
                {relativeDay(goal.targetDate)}
              </Text>
            </View>
          )}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing['md+'] },
  body: { flex: 1, gap: spacing.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing['xs+'], flexWrap: 'wrap' },
  typeDot: { width: 7, height: 7, borderRadius: radius.xs },
  targetRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
