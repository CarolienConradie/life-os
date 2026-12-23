import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { IconButton } from '@/components/IconButton';
import { Pressable } from '@/components/Pressable';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { TaskComposer, TaskRow } from '@/features';
import { ListEditSheet } from '@/features/tasks/ListEditSheet';
import { bySection, resolveList } from '@/features/tasks/taskLists';
import { useTaskLists } from '@/hooks/useTaskLists';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import type { Task } from '@/types';

type ListRoute = RouteProp<AppStackParamList, 'TaskList'>;
type Nav = NativeStackNavigationProp<AppStackParamList>;

const byDue = (a: Task, b: Task) =>
  (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') ||
  a.createdAt.localeCompare(b.createdAt);

/**
 * A list's page (item 12): what's open in it, under its sections, with a +
 * that files into it; what's done, folded away. Edit changes the
 * list itself. It was a category: a chip that filtered the Tasks tab.
 */
export function TaskListScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const { listId } = useRoute<ListRoute>().params;
  const lists = useTaskLists();
  const list = resolveList(listId, lists, theme.colors.textMuted);
  const tasks = useTasksStore((s) => s.tasks);
  const toggle = useTasksStore((s) => s.toggle);
  const updateTaskList = useSettingsStore((s) => s.updateTaskList);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [showDone, setShowDone] = useState(false);

  const inList = useMemo(() => tasks.filter((t) => t.category === listId), [tasks, listId]);
  const open = useMemo(() => inList.filter((t) => !t.completed).sort(byDue), [inList]);
  const done = useMemo(() => inList.filter((t) => t.completed), [inList]);
  const groups = bySection(open, list);
  const close = () =>
    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Tabs', { screen: 'Tasks' });

  const row = (t: Task, i: number) => (
    <View key={t.id}>
      {i > 0 && <Divider />}
      <TaskRow
        task={t}
        showList={false}
        onToggle={() => void toggle(t.id)}
        onPress={() => navigation.navigate('TaskDetail', { taskId: t.id })}
      />
    </View>
  );

  return (
    <Screen scroll narrow>
      <View style={styles.header}>
        <IconButton icon="chevron-back" onPress={close} accessibilityLabel="Go back" />
        <View style={[styles.dot, { backgroundColor: list.color }]} />
        <View style={{ flex: 1 }}>
          <Text variant="title" heading={1} numberOfLines={1}>
            {list.label}
          </Text>
          <Text variant="caption" color="textMuted">
            {open.length} open
            {list.sections.length > 0
              ? ` · ${list.sections.length} ${list.sections.length === 1 ? 'section' : 'sections'}`
              : ''}
          </Text>
        </View>
        <IconButton
          icon="create-outline"
          tone="soft"
          onPress={() => setEditing(true)}
          accessibilityLabel={`Edit the list ${list.label}`}
        />
        {/* Put away: brought back first, then added to. */}
        {!list.archived && (
          <IconButton
            icon="add"
            size={24}
            color={theme.colors.onPrimary}
            style={{ backgroundColor: theme.colors.primary }}
            onPress={() => setAdding(true)}
            accessibilityLabel={`Add a task to ${list.label}`}
          />
        )}
      </View>

      {list.archived && (
        <View style={[styles.archived, { backgroundColor: theme.colors.backgroundDim }]}>
          <Text variant="caption" color="textSecondary" style={{ flex: 1 }}>
            Archived: off the lists and the form. Its tasks are kept.
          </Text>
          <Pressable
            onPress={() => updateTaskList(list.id, { archived: false })}
            accessibilityRole="button"
            accessibilityLabel={`Bring back ${list.label}`}
            hitSlop={8}
          >
            <Text variant="caption" color="accentDeep" style={{ fontWeight: '700' }}>
              Bring it back
            </Text>
          </Pressable>
        </View>
      )}

      {open.length === 0 && list.sections.length === 0 ? (
        <Text variant="body" color="textMuted" center style={styles.empty}>
          Nothing open in this list.
        </Text>
      ) : (
        groups.map((g) => (
          <View key={g.section ?? '–'} style={styles.group}>
            {g.section !== null && (
              <Text variant="label" color="textMuted">
                {g.section}
              </Text>
            )}
            {g.tasks.length === 0 ? (
              <Text variant="caption" color="textMuted">
                Nothing here yet
              </Text>
            ) : (
              <Card padding={4}>{g.tasks.map(row)}</Card>
            )}
          </View>
        ))
      )}

      {done.length > 0 && (
        <View style={styles.group}>
          <Pressable
            onPress={() => setShowDone((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showDone }}
            aria-expanded={showDone}
            accessibilityLabel={`Done, ${done.length}`}
          >
            <Text variant="label" color="textMuted">
              Done · {done.length} {showDone ? '▴' : '▾'}
            </Text>
          </Pressable>
          {showDone && <Card padding={4}>{done.map(row)}</Card>}
        </View>
      )}

      <TaskComposer visible={adding} listId={list.id} onClose={() => setAdding(false)} />
      <ListEditSheet
        list={editing ? list : null}
        onClose={() => setEditing(false)}
        onDeleted={close}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: spacing.sm },
  dot: { width: 12, height: 12, borderRadius: radius.full },
  archived: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    marginTop: spacing.md,
  },
  empty: { marginTop: spacing['3xl'] },
  group: { marginTop: spacing.xl, gap: spacing.sm },
});
