import { Ionicons } from '@expo/vector-icons';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Checkbox } from '@/components/Checkbox';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { ProgressRing } from '@/components/ProgressRing';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { GOAL_HORIZON_LABEL, GOAL_TYPE_BY_ID } from '@/constants/goals';
import { radius, spacing } from '@/constants/theme';
import { GoalComposer, LinkPickerSheet } from '@/features';
import { useGoalRollup } from '@/hooks/useGoalProgress';
import { useTheme } from '@/hooks/useTheme';
import type { RetiredScreenParamList } from '@/navigation/types';
import { selectGoalById, useGoalsStore } from '@/store/goalsStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useTasksStore } from '@/store/tasksStore';
import { useValuesStore } from '@/store/valuesStore';
import { animateLayout, haptic, relativeDay } from '@/utils';

type DetailRoute = RouteProp<RetiredScreenParamList, 'GoalDetail'>;
const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)}%`);

export function GoalDetailScreen() {
  const theme = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RetiredScreenParamList>>();
  const route = useRoute<DetailRoute>();
  const goal = useGoalsStore(selectGoalById(route.params.goalId));
  const parent = useGoalsStore((s) =>
    goal?.parentGoalId ? (s.goals.find((g) => g.id === goal.parentGoalId) ?? null) : null,
  );
  const addMilestone = useGoalsStore((s) => s.addMilestone);
  const toggleMilestone = useGoalsStore((s) => s.toggleMilestone);
  const removeMilestone = useGoalsStore((s) => s.removeMilestone);
  const toggleLinkedTask = useGoalsStore((s) => s.toggleLinkedTask);
  const toggleLinkedHabit = useGoalsStore((s) => s.toggleLinkedHabit);
  const setStatus = useGoalsStore((s) => s.setStatus);
  const remove = useGoalsStore((s) => s.remove);

  const tasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);
  const valueName = useValuesStore((s) =>
    goal?.valueId ? (s.values.find((v) => v.id === goal.valueId)?.name ?? undefined) : undefined,
  );
  const rollup = useGoalRollup(
    goal ??
      ({
        id: '',
        milestones: [],
        linkedTaskIds: [],
        linkedHabitIds: [],
        status: 'active',
      } as never),
  );
  const progress = rollup.direct;

  const [editing, setEditing] = useState(false);
  const [linkSheet, setLinkSheet] = useState<'task' | 'habit' | null>(null);
  const [newMilestone, setNewMilestone] = useState('');

  if (!goal) {
    return (
      <Screen>
        <View style={styles.header}>
          <IconButton
            icon="chevron-back"
            onPress={() => navigation.goBack()}
            accessibilityLabel="Go back"
          />
        </View>
        <Text variant="body" color="textMuted" center style={{ marginTop: spacing['5xl'] }}>
          This goal is no longer available.
        </Text>
      </Screen>
    );
  }

  const meta = GOAL_TYPE_BY_ID[goal.type];
  const accent = meta.color;
  const done = goal.status === 'completed';
  const linkedTasks = tasks.filter((t) => goal.linkedTaskIds.includes(t.id));
  // Consider a habit "linked" if either the goal points at it (existing
  // LinkPickerSheet flow) or the habit tags this goal (new habit-composer
  // "Linked goals" chip). Union both so either direction shows up here.
  const linkedHabits = habits.filter(
    (h) => goal.linkedHabitIds.includes(h.id) || (h.linkedGoalIds ?? []).includes(goal.id),
  );
  const childMean = rollup.childCount
    ? rollup.children.reduce((s, c) => s + c.overall, 0) / rollup.childCount
    : null;

  function submitMilestone() {
    const text = newMilestone.trim();
    if (!text) return;
    haptic.light();
    addMilestone(goal!.id, text);
    setNewMilestone('');
  }

  function confirmDelete() {
    Alert.alert('Delete goal', `Permanently remove “${goal!.title}”?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          remove(goal!.id);
          navigation.goBack();
        },
      },
    ]);
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          onPress={() => navigation.goBack()}
          accessibilityLabel="Go back"
        />
        <IconButton
          icon="create-outline"
          tone="surface"
          size={18}
          onPress={() => setEditing(true)}
          accessibilityLabel="Edit goal"
        />
      </View>

      {/* Identity */}
      <View style={styles.identity}>
        <View style={[styles.icon, { backgroundColor: accent + '22' }]}>
          <Ionicons name={meta.icon as keyof typeof Ionicons.glyphMap} size={24} color={accent} />
        </View>
        <Text variant="title" center>
          {goal.title}
        </Text>
        <Text variant="caption" color="textMuted">
          {meta.label} · {GOAL_HORIZON_LABEL[goal.horizon]}
          {goal.targetDate ? ` · ${relativeDay(goal.targetDate)}` : ''}
        </Text>
        {valueName && (
          <View style={styles.valueRow}>
            <Ionicons name="compass-outline" size={13} color={theme.colors.accentDeep} />
            <Text variant="caption" color="accentDeep">
              In service of {valueName}
            </Text>
          </View>
        )}
        {parent && (
          <Pressable
            style={styles.valueRow}
            onPress={() => navigation.push('GoalDetail', { goalId: parent.id })}
            hitSlop={6}
          >
            <Ionicons name="arrow-up-outline" size={13} color={theme.colors.textMuted} />
            <Text variant="caption" color="textMuted">
              Part of {parent.title}
            </Text>
          </Pressable>
        )}
        {goal.description ? (
          <Text variant="body" color="textSecondary" center style={styles.description}>
            {goal.description}
          </Text>
        ) : null}
      </View>

      {/* Progress */}
      <Card padding={20} style={styles.progressCard}>
        <ProgressRing
          progress={rollup.overall}
          size={104}
          strokeWidth={9}
          color={done ? theme.colors.success : accent}
          label={`${Math.round(rollup.overall * 100)}%`}
          caption={done ? 'complete' : 'progress'}
        />
        <View style={styles.breakdown}>
          <BreakdownRow label="Milestones" value={pct(progress.milestones)} />
          <BreakdownRow label="Linked tasks" value={pct(progress.tasks)} />
          <BreakdownRow label="Linked habits" value={pct(progress.habits)} />
          {rollup.childCount > 0 && <BreakdownRow label="From sub-goals" value={pct(childMean)} />}
        </View>
      </Card>

      {/* Feeding goals — the sub-goals that roll up into this one */}
      {rollup.childCount > 0 && (
        <>
          <Text variant="label" color="textMuted" style={styles.sectionLabel}>
            Feeding goals
          </Text>
          <Card padding={8} style={styles.block}>
            {rollup.children.map(({ goal: child, overall }) => (
              <Pressable
                key={child.id}
                style={styles.feedRow}
                onPress={() => navigation.push('GoalDetail', { goalId: child.id })}
              >
                <View
                  style={[styles.feedDot, { backgroundColor: GOAL_TYPE_BY_ID[child.type].color }]}
                />
                <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>
                  {child.title}
                </Text>
                <Text variant="caption" color="textFaint">
                  {GOAL_HORIZON_LABEL[child.horizon]}
                </Text>
                <Text variant="bodyStrong" style={styles.feedPct}>
                  {Math.round(overall * 100)}%
                </Text>
              </Pressable>
            ))}
          </Card>
        </>
      )}

      {/* Milestones */}
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        Milestones
      </Text>
      <Card padding={8} style={styles.block}>
        {goal.milestones.length === 0 && (
          <Text variant="caption" color="textFaint" style={styles.emptyInline}>
            Break this goal into smaller steps.
          </Text>
        )}
        {goal.milestones.map((m) => (
          <View key={m.id} style={styles.msRow}>
            <Checkbox
              checked={m.completed}
              color={accent}
              accessibilityLabel={`Complete milestone ${m.title}`}
              onToggle={() => {
                animateLayout();
                toggleMilestone(goal.id, m.id);
              }}
            />
            <Text
              variant="body"
              style={[
                styles.msTitle,
                m.completed && {
                  color: theme.colors.textFaint,
                  textDecorationLine: 'line-through',
                },
              ]}
              numberOfLines={2}
            >
              {m.title}
            </Text>
            <IconButton
              icon="close"
              size={16}
              color={theme.colors.textFaint}
              onPress={() => {
                animateLayout();
                removeMilestone(goal.id, m.id);
              }}
              accessibilityLabel="Remove milestone"
            />
          </View>
        ))}
        <View style={styles.addMsRow}>
          <Input
            containerStyle={{ flex: 1 }}
            icon="add-circle-outline"
            placeholder="Add a milestone"
            value={newMilestone}
            onChangeText={setNewMilestone}
            onSubmitEditing={submitMilestone}
            returnKeyType="done"
          />
        </View>
      </Card>

      {/* Linked tasks */}
      <View style={styles.sectionHeader}>
        <Text variant="label" color="textMuted">
          Linked tasks
        </Text>
        <Pressable onPress={() => setLinkSheet('task')} hitSlop={8} style={styles.linkBtn}>
          <Ionicons name="add" size={15} color={theme.colors.accentDeep} />
          <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
            Link
          </Text>
        </Pressable>
      </View>
      <Card padding={linkedTasks.length ? 8 : 16} style={styles.block}>
        {linkedTasks.length === 0 ? (
          <Text variant="caption" color="textFaint">
            Connect tasks that move this goal forward.
          </Text>
        ) : (
          linkedTasks.map((t) => (
            <LinkedRow
              key={t.id}
              title={t.title}
              icon={t.completed ? 'checkmark-circle' : 'ellipse-outline'}
              iconColor={t.completed ? theme.colors.success : theme.colors.textMuted}
              onUnlink={() => toggleLinkedTask(goal.id, t.id)}
            />
          ))
        )}
      </Card>

      {/* Linked habits */}
      <View style={styles.sectionHeader}>
        <Text variant="label" color="textMuted">
          Linked habits
        </Text>
        <Pressable onPress={() => setLinkSheet('habit')} hitSlop={8} style={styles.linkBtn}>
          <Ionicons name="add" size={15} color={theme.colors.accentDeep} />
          <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
            Link
          </Text>
        </Pressable>
      </View>
      <Card padding={linkedHabits.length ? 8 : 16} style={styles.block}>
        {linkedHabits.length === 0 ? (
          <Text variant="caption" color="textFaint">
            Connect habits that build toward this goal.
          </Text>
        ) : (
          linkedHabits.map((h) => (
            <LinkedRow
              key={h.id}
              title={h.name}
              icon={(h.icon as keyof typeof Ionicons.glyphMap) ?? 'repeat-outline'}
              iconColor={h.color || accent}
              onUnlink={() => toggleLinkedHabit(goal.id, h.id)}
            />
          ))
        )}
      </Card>

      {/* Actions */}
      <View style={styles.actions}>
        <Button
          label={done ? 'Reopen goal' : 'Mark complete'}
          icon={done ? 'refresh-outline' : 'checkmark'}
          variant={done ? 'secondary' : 'primary'}
          onPress={() => {
            haptic.success();
            setStatus(goal.id, done ? 'active' : 'completed');
          }}
        />
        <View style={styles.actionRow}>
          <View style={{ flex: 1 }}>
            <Button
              label="Archive"
              variant="ghost"
              size="md"
              onPress={() => setStatus(goal.id, 'archived')}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Delete" variant="danger" size="md" onPress={confirmDelete} />
          </View>
        </View>
      </View>

      <GoalComposer visible={editing} goal={goal} onClose={() => setEditing(false)} />
      {linkSheet && (
        <LinkPickerSheet
          visible
          goalId={goal.id}
          type={linkSheet}
          onClose={() => setLinkSheet(null)}
        />
      )}
    </Screen>
  );
}

function BreakdownRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.breakdownRow}>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
      <Text variant="bodyStrong">{value}</Text>
    </View>
  );
}

function LinkedRow({
  title,
  icon,
  iconColor,
  onUnlink,
}: {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  onUnlink: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.linkedRow}>
      <Ionicons name={icon} size={18} color={iconColor} />
      <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>
        {title}
      </Text>
      <IconButton
        icon="close"
        size={16}
        color={theme.colors.textFaint}
        onPress={onUnlink}
        accessibilityLabel="Unlink from goal"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
  },
  identity: {
    alignItems: 'center',
    gap: spacing['xs+'],
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs },
  description: { maxWidth: 300, marginTop: spacing.xs },
  progressCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
  breakdown: { flex: 1, gap: spacing['sm+'] },
  breakdownRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionLabel: { marginTop: spacing['2xl'], marginBottom: spacing['sm+'], marginLeft: spacing.xs },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing['2xl'],
    marginBottom: spacing['sm+'],
    marginLeft: spacing.xs,
  },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  block: {},
  emptyInline: { padding: spacing.sm },
  msRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  msTitle: { flex: 1 },
  addMsRow: { flexDirection: 'row', paddingHorizontal: spacing.xs, paddingTop: spacing.xs },
  linkedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  feedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingVertical: spacing['sm+'],
    paddingHorizontal: spacing.sm,
  },
  feedDot: { width: 8, height: 8, borderRadius: radius.full },
  feedPct: { width: 44, textAlign: 'right' },
  actions: { marginTop: spacing['3xl'], gap: spacing['sm+'] },
  actionRow: { flexDirection: 'row', gap: spacing['sm+'] },
});
