import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { GoalCard, GoalComposer } from '@/features';
import { useTheme } from '@/hooks/useTheme';
import type { RetiredScreenParamList } from '@/navigation/types';
import { useGoalsStore } from '@/store/goalsStore';

type Nav = NativeStackNavigationProp<RetiredScreenParamList>;

export function GoalsScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const goals = useGoalsStore((s) => s.goals);
  const [composerOpen, setComposerOpen] = useState(false);

  const active = useMemo(() => goals.filter((g) => g.status === 'active'), [goals]);
  const completed = useMemo(() => goals.filter((g) => g.status === 'completed'), [goals]);

  return (
    <Screen scroll>
      <View style={styles.header}>
        {navigation.canGoBack() && (
          <IconButton
            icon="chevron-back"
            onPress={() => navigation.goBack()}
            accessibilityLabel="Go back"
          />
        )}
        <View style={styles.titles}>
          <Text variant="title">Goals</Text>
          <Text variant="caption" color="textMuted">
            {active.length ? `${active.length} in progress` : 'The bigger picture'}
          </Text>
        </View>
        <Pressable
          onPress={() => setComposerOpen(true)}
          style={[styles.addBtn, { backgroundColor: theme.colors.primary }]}
          accessibilityRole="button"
          accessibilityLabel="Add goal"
        >
          <Ionicons name="add" size={22} color={theme.colors.onPrimary} />
        </Pressable>
      </View>

      {goals.length === 0 ? (
        <EmptyState
          icon="flag-outline"
          title="No goals yet"
          message="Define a long-term goal, break it into milestones, and connect your daily habits and tasks to it."
          actionLabel="Create a goal"
          onAction={() => setComposerOpen(true)}
        />
      ) : (
        <>
          <View style={styles.list}>
            {active.map((goal) => (
              <GoalCard
                key={goal.id}
                goal={goal}
                onPress={() => navigation.navigate('GoalDetail', { goalId: goal.id })}
              />
            ))}
          </View>

          {completed.length > 0 && (
            <View style={styles.section}>
              <Text variant="label" color="textMuted" style={styles.sectionLabel}>
                Completed · {completed.length}
              </Text>
              <View style={styles.list}>
                {completed.map((goal) => (
                  <GoalCard
                    key={goal.id}
                    goal={goal}
                    onPress={() => navigation.navigate('GoalDetail', { goalId: goal.id })}
                  />
                ))}
              </View>
            </View>
          )}
        </>
      )}

      <GoalComposer visible={composerOpen} onClose={() => setComposerOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.sm,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  titles: { flex: 1 },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { gap: spacing.md },
  section: { marginTop: spacing['2xl'] },
  sectionLabel: { marginBottom: spacing['sm+'], marginLeft: spacing.xs },
});
