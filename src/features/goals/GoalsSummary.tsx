import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { ProgressBar } from '@/components/ProgressBar';
import { Text } from '@/components/Text';
import { GOAL_TYPE_BY_ID } from '@/constants/goals';
import { radius, spacing } from '@/constants/theme';
import { useGoalRollup } from '@/hooks/useGoalProgress';
import { useTheme } from '@/hooks/useTheme';
import { selectActiveGoals, useGoalsStore } from '@/store/goalsStore';
import type { Goal } from '@/types';

interface GoalsSummaryProps {
  onOpenGoal: (id: string) => void;
  onAdd: () => void;
}

/** Compact dashboard view of active goals with live progress. */
export function GoalsSummary({ onOpenGoal, onAdd }: GoalsSummaryProps) {
  const goals = useGoalsStore(selectActiveGoals);

  if (goals.length === 0) {
    return (
      <Card tone="muted" padding={16}>
        <Text variant="body" color="textMuted" style={styles.emptyText}>
          No goals yet. Name something you’re working toward — then connect your daily habits and
          tasks to it.
        </Text>
        <Button
          label="Set a goal"
          variant="secondary"
          size="sm"
          icon="flag-outline"
          fullWidth={false}
          onPress={onAdd}
        />
      </Card>
    );
  }

  return (
    <Card padding={6}>
      {goals.slice(0, 3).map((goal, i) => (
        <GoalRow key={goal.id} goal={goal} first={i === 0} onPress={() => onOpenGoal(goal.id)} />
      ))}
    </Card>
  );
}

function GoalRow({ goal, first, onPress }: { goal: Goal; first: boolean; onPress: () => void }) {
  const theme = useTheme();
  const meta = GOAL_TYPE_BY_ID[goal.type];
  const progress = useGoalRollup(goal);

  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.row,
        !first && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.colors.borderSoft,
        },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: meta.color + '22' }]}>
        <Ionicons name={meta.icon as keyof typeof Ionicons.glyphMap} size={16} color={meta.color} />
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
            {goal.title}
          </Text>
          <Text variant="caption" color="textMuted">
            {Math.round(progress.overall * 100)}%
          </Text>
        </View>
        <ProgressBar progress={progress.overall} height={6} color={meta.color} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  emptyText: { marginBottom: spacing['md+'] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing['sm+'],
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: spacing['xs+'] },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
