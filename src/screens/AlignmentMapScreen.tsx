import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { ProgressRing } from '@/components/ProgressRing';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { GOAL_HORIZON_LABEL, GOAL_TYPE_BY_ID } from '@/constants/goals';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { RetiredScreenParamList } from '@/navigation/types';
import { useGoalsStore } from '@/store/goalsStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useTasksStore } from '@/store/tasksStore';
import { selectOrderedValues, useValuesStore } from '@/store/valuesStore';
import { buildAlignmentMap, flattenNodes, type MapGoalNode } from '@/utils';

type Nav = NativeStackNavigationProp<RetiredScreenParamList>;

function coherenceLabel(score: number): string {
  if (score >= 0.8) return 'Beautifully connected';
  if (score >= 0.6) return 'Well connected';
  if (score >= 0.4) return 'Some loose threads';
  return 'Lots of loose threads';
}

export function AlignmentMapScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();

  const values = useValuesStore(selectOrderedValues);
  const goals = useGoalsStore((s) => s.goals);
  const habits = useHabitsStore((s) => s.habits);
  const tasks = useTasksStore((s) => s.tasks);

  const map = useMemo(
    () => buildAlignmentMap({ values, goals, habits, tasks }),
    [values, goals, habits, tasks],
  );
  const { coherence: c } = map;

  const isEmpty = c.totalValues === 0 && c.totalGoals === 0;
  const toneFor = (s: number) =>
    s >= 0.6 ? theme.colors.accent : s >= 0.4 ? theme.colors.warning : theme.colors.danger;

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          onPress={() => navigation.goBack()}
          accessibilityLabel="Go back"
        />
        <View style={styles.headerTitles}>
          <Text variant="title">Alignment map</Text>
          <Text variant="caption" color="textMuted">
            How your life connects
          </Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      {isEmpty ? (
        <Card tone="muted" padding={20} style={styles.block}>
          <Text variant="body" color="textMuted" style={{ marginBottom: spacing['md+'] }}>
            Your map is empty. Name a value or set a goal, then link the habits and tasks that bring
            it to life — the connections will appear here.
          </Text>
          <View style={styles.emptyActions}>
            <Pressable
              style={[styles.emptyBtn, { backgroundColor: theme.colors.accentSoft }]}
              onPress={() => navigation.navigate('Values')}
            >
              <Ionicons name="compass-outline" size={15} color={theme.colors.accentDeep} />
              <Text variant="bodyStrong" color="accentDeep">
                Values
              </Text>
            </Pressable>
            <Pressable
              style={[styles.emptyBtn, { backgroundColor: theme.colors.accentSoft }]}
              onPress={() => navigation.navigate('Goals')}
            >
              <Ionicons name="flag-outline" size={15} color={theme.colors.accentDeep} />
              <Text variant="bodyStrong" color="accentDeep">
                Goals
              </Text>
            </Pressable>
          </View>
        </Card>
      ) : (
        <>
          {/* Coherence */}
          <Card padding={20} style={styles.block}>
            <View style={styles.coherenceTop}>
              <ProgressRing
                progress={c.score}
                size={92}
                strokeWidth={8}
                color={toneFor(c.score)}
                label={`${Math.round(c.score * 100)}`}
                caption="/ 100"
              />
              <View style={styles.coherenceText}>
                <Text variant="label" color="textMuted">
                  Life coherence
                </Text>
                <Text variant="heading">{coherenceLabel(c.score)}</Text>
                <Text variant="caption" color="textMuted">
                  How much of each layer connects to the next
                </Text>
              </View>
            </View>
            <View style={styles.stats}>
              <StatRow label="Values with goals" have={c.valuesWithGoals} total={c.totalValues} />
              <StatRow label="Goals tied to a value" have={c.goalsWithValue} total={c.totalGoals} />
              <StatRow
                label="Habits linked to a goal"
                have={c.habitsLinked}
                total={c.totalHabits}
              />
              <StatRow label="Open tasks linked" have={c.tasksLinked} total={c.totalTasks} />
            </View>
          </Card>

          {/* Value groups */}
          {map.groups.map((group) => (
            <View key={group.value!.id} style={styles.group}>
              <Pressable style={styles.valueHead} onPress={() => navigation.navigate('Values')}>
                <View style={[styles.valueIcon, { backgroundColor: theme.colors.accentSoft }]}>
                  <Ionicons name="compass" size={16} color={theme.colors.accentDeep} />
                </View>
                <Text variant="subheading" style={{ flex: 1 }} numberOfLines={1}>
                  {group.value!.name}
                </Text>
                <Text variant="caption" color="textMuted">
                  {group.goalCount} {group.goalCount === 1 ? 'goal' : 'goals'}
                </Text>
              </Pressable>
              <Card padding={6}>
                {group.goals.length === 0 ? (
                  <Text variant="caption" color="textFaint" style={styles.emptyHint}>
                    No goals ladder up to this value yet.
                  </Text>
                ) : (
                  flattenNodes(group.goals).map((node) => (
                    <GoalRow
                      key={node.goal.id}
                      node={node}
                      onOpen={() => navigation.push('GoalDetail', { goalId: node.goal.id })}
                      onOpenHabit={(id) => navigation.navigate('HabitDetail', { habitId: id })}
                    />
                  ))
                )}
              </Card>
            </View>
          ))}

          {/* Goals not tied to any value */}
          {map.unaligned.length > 0 && (
            <View style={styles.group}>
              <View style={styles.valueHead}>
                <View style={[styles.valueIcon, { backgroundColor: theme.colors.warningSoft }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={theme.colors.warning} />
                </View>
                <Text variant="subheading" style={{ flex: 1 }}>
                  Not tied to a value
                </Text>
              </View>
              <Card padding={6}>
                {flattenNodes(map.unaligned).map((node) => (
                  <GoalRow
                    key={node.goal.id}
                    node={node}
                    onOpen={() => navigation.push('GoalDetail', { goalId: node.goal.id })}
                    onOpenHabit={(id) => navigation.navigate('HabitDetail', { habitId: id })}
                  />
                ))}
              </Card>
            </View>
          )}

          {/* Loose threads */}
          {(map.looseHabits.length > 0 || map.looseTasks.length > 0) && (
            <View style={styles.group}>
              <View style={styles.valueHead}>
                <View style={[styles.valueIcon, { backgroundColor: theme.colors.backgroundDim }]}>
                  <Ionicons name="unlink-outline" size={16} color={theme.colors.textMuted} />
                </View>
                <Text variant="subheading" style={{ flex: 1 }}>
                  Unconnected
                </Text>
              </View>
              <Card padding={16}>
                <Text variant="caption" color="textMuted" style={styles.looseCopy}>
                  These aren’t linked to any goal. Connect them from a goal to fold them into the
                  picture.
                </Text>
                <View style={styles.pills}>
                  {map.looseHabits.map((h) => (
                    <Pressable
                      key={h.id}
                      style={[styles.pill, { backgroundColor: theme.colors.backgroundDim }]}
                      onPress={() => navigation.navigate('HabitDetail', { habitId: h.id })}
                    >
                      <Ionicons
                        name={(h.icon as keyof typeof Ionicons.glyphMap) ?? 'repeat-outline'}
                        size={13}
                        color={h.color}
                      />
                      <Text variant="caption">{h.name}</Text>
                    </Pressable>
                  ))}
                  {map.looseTasks.map((t) => (
                    <View
                      key={t.id}
                      style={[styles.pill, { backgroundColor: theme.colors.backgroundDim }]}
                    >
                      <Ionicons name="ellipse-outline" size={13} color={theme.colors.textMuted} />
                      <Text variant="caption" numberOfLines={1}>
                        {t.title}
                      </Text>
                    </View>
                  ))}
                </View>
              </Card>
            </View>
          )}
        </>
      )}

      <Text variant="caption" color="textFaint" center style={styles.footer}>
        Values → Goals → Habits & Tasks
      </Text>
    </Screen>
  );
}

// ── sub-components ────────────────────────────────────────────────────────────
function StatRow({ label, have, total }: { label: string; have: number; total: number }) {
  const theme = useTheme();
  const complete = total > 0 && have === total;
  return (
    <View style={styles.statRow}>
      <Text variant="caption" color="textSecondary" style={{ flex: 1 }}>
        {label}
      </Text>
      <Text variant="bodyStrong" color={complete ? 'accent' : total === 0 ? 'textFaint' : 'text'}>
        {total === 0 ? '—' : `${have}/${total}`}
      </Text>
      {complete && <Ionicons name="checkmark-circle" size={15} color={theme.colors.accent} />}
    </View>
  );
}

function GoalRow({
  node,
  onOpen,
  onOpenHabit,
}: {
  node: MapGoalNode;
  onOpen: () => void;
  onOpenHabit: (id: string) => void;
}) {
  const theme = useTheme();
  const { goal, depth, habits, tasks } = node;
  const color = GOAL_TYPE_BY_ID[goal.type].color;
  const openTasks = tasks.filter((t) => !t.completed).length;

  return (
    <View style={{ marginLeft: depth * 16 }}>
      <Pressable style={styles.goalRow} onPress={onOpen}>
        {depth > 0 && <View style={[styles.connector, { borderColor: theme.colors.borderSoft }]} />}
        <View style={[styles.goalDot, { backgroundColor: color }]} />
        <View style={{ flex: 1 }}>
          <View style={styles.goalTitleRow}>
            <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
              {goal.title}
            </Text>
            <Text variant="caption" color="textFaint">
              {GOAL_HORIZON_LABEL[goal.horizon]}
            </Text>
          </View>
          {(habits.length > 0 || openTasks > 0) && (
            <View style={styles.conns}>
              {habits.map((h) => (
                <Pressable
                  key={h.id}
                  style={[styles.conn, { backgroundColor: theme.colors.backgroundDim }]}
                  onPress={() => onOpenHabit(h.id)}
                >
                  <Ionicons
                    name={(h.icon as keyof typeof Ionicons.glyphMap) ?? 'repeat-outline'}
                    size={11}
                    color={h.color}
                  />
                  <Text variant="caption" color="textMuted">
                    {h.name}
                  </Text>
                </Pressable>
              ))}
              {openTasks > 0 && (
                <View style={[styles.conn, { backgroundColor: theme.colors.backgroundDim }]}>
                  <Ionicons
                    name="checkmark-circle-outline"
                    size={11}
                    color={theme.colors.textMuted}
                  />
                  <Text variant="caption" color="textMuted">
                    {openTasks} {openTasks === 1 ? 'task' : 'tasks'}
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.sm,
    marginBottom: spacing.md,
  },
  headerTitles: { flex: 1, alignItems: 'center', gap: spacing['2xs'] },
  block: { marginBottom: spacing.md },
  coherenceTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
  coherenceText: { flex: 1, gap: spacing.xs },
  stats: { marginTop: spacing.xl, gap: spacing.md },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  group: { marginTop: spacing['md+'], gap: spacing['sm+'] },
  valueHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    marginLeft: spacing['2xs'],
  },
  valueIcon: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyHint: { padding: spacing.md },
  goalRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing['sm+'],
    paddingVertical: spacing['sm+'],
    paddingHorizontal: spacing.sm,
  },
  connector: {
    position: 'absolute',
    left: -8,
    top: 0,
    bottom: 0,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  goalDot: { width: 8, height: 8, borderRadius: radius.full, marginTop: spacing['xs+'] },
  goalTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  conns: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['xs+'], marginTop: spacing.sm },
  conn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  looseCopy: { marginBottom: spacing.md },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing['sm+'],
    paddingVertical: spacing['xs+'],
    borderRadius: radius.sm,
    maxWidth: '100%',
  },
  emptyActions: { flexDirection: 'row', gap: spacing['sm+'] },
  emptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['xs+'],
    paddingHorizontal: spacing['md+'],
    paddingVertical: spacing['sm+'],
    borderRadius: radius.md,
  },
  footer: { marginTop: spacing['3xl'] },
});
