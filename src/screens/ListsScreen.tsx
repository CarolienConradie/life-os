import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AddCategorySheet } from '@/components/AddCategorySheet';
import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { Pressable } from '@/components/Pressable';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import type { TaskList } from '@/features/tasks/taskLists';
import { useTaskLists } from '@/hooks/useTaskLists';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';

type Nav = NativeStackNavigationProp<AppStackParamList>;

/**
 * Every task list (item 12): in their order, moved up or down here, each
 * with what's open in it; a new one; and the archived, folded away. A list
 * opens its own page.
 */
export function ListsScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const lists = useTaskLists();
  const tasks = useTasksStore((s) => s.tasks);
  const reorderTaskLists = useSettingsStore((s) => s.reorderTaskLists);
  const addTaskCategory = useSettingsStore((s) => s.addTaskCategory);
  const [adding, setAdding] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const openCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of tasks) {
      if (!t.completed) counts.set(t.category, (counts.get(t.category) ?? 0) + 1);
    }
    return counts;
  }, [tasks]);
  const active = lists.filter((l) => !l.archived);
  const archived = lists.filter((l) => l.archived);
  const close = () =>
    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Tabs', { screen: 'Tasks' });

  function move(id: string, by: -1 | 1) {
    const ids = active.map((l) => l.id);
    const i = ids.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    // The archived keep their places after the rest.
    reorderTaskLists([...ids, ...archived.map((l) => l.id)]);
  }

  const row = (l: TaskList, i: number, movable: boolean) => (
    <View
      key={l.id}
      style={[
        styles.row,
        { borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
      ]}
    >
      <Pressable
        onPress={() => navigation.navigate('TaskList', { listId: l.id })}
        accessibilityRole="button"
        accessibilityLabel={`${l.label}, ${openCount.get(l.id) ?? 0} open`}
        style={({ pressed }) => [
          styles.rowMain,
          pressed && { opacity: theme.interaction.pressedOpacity },
        ]}
      >
        <View style={[styles.dot, { backgroundColor: l.color }]} />
        <View style={{ flex: 1 }}>
          <Text variant="body" numberOfLines={1}>
            {l.label}
          </Text>
          <Text variant="caption" color="textMuted">
            {openCount.get(l.id) ?? 0} open
            {l.sections.length > 0 ? ` · ${l.sections.length} sections` : ''}
          </Text>
        </View>
      </Pressable>
      {movable && (
        <View style={styles.moves}>
          {/* Only the moves it can make: none up from the top, down from the end. */}
          {i > 0 ? (
            <IconButton
              icon="chevron-up"
              size={16}
              onPress={() => move(l.id, -1)}
              accessibilityLabel={`Move ${l.label} up`}
            />
          ) : (
            <View style={styles.moveSpacer} />
          )}
          {i < active.length - 1 ? (
            <IconButton
              icon="chevron-down"
              size={16}
              onPress={() => move(l.id, 1)}
              accessibilityLabel={`Move ${l.label} down`}
            />
          ) : (
            <View style={styles.moveSpacer} />
          )}
        </View>
      )}
      <Ionicons name="chevron-forward" size={16} color={theme.colors.textFaint} />
    </View>
  );

  return (
    <Screen scroll narrow>
      <View style={styles.header}>
        <IconButton icon="chevron-back" onPress={close} accessibilityLabel="Go back" />
        <Text variant="title" heading={1} style={{ flex: 1 }}>
          Lists
        </Text>
      </View>
      <Text variant="caption" color="textMuted" style={styles.intro}>
        Every task is in one list. Rename, recolour, give one sections, or archive it from its page.
      </Text>

      <View style={styles.list}>{active.map((l, i) => row(l, i, true))}</View>

      <Button
        label="New list"
        icon="add-outline"
        variant="ghost"
        onPress={() => setAdding(true)}
        style={styles.add}
      />

      {archived.length > 0 && (
        <View style={styles.archived}>
          <Pressable
            onPress={() => setShowArchived((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showArchived }}
            aria-expanded={showArchived}
            accessibilityLabel={`Archived, ${archived.length}`}
          >
            <Text variant="label" color="textMuted">
              Archived · {archived.length} {showArchived ? '▴' : '▾'}
            </Text>
          </Pressable>
          {showArchived && (
            <View style={styles.list}>{archived.map((l, i) => row(l, i, false))}</View>
          )}
        </View>
      )}

      <AddCategorySheet
        noun="list"
        visible={adding}
        onClose={() => setAdding(false)}
        onAdd={(cat) => {
          addTaskCategory({ ...cat, order: lists.length });
          setAdding(false);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: spacing.sm },
  intro: { marginTop: spacing.sm },
  list: { gap: spacing.sm, marginTop: spacing.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingRight: spacing.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingLeft: spacing.md,
  },
  dot: { width: 10, height: 10, borderRadius: radius.full },
  moves: { flexDirection: 'row' },
  moveSpacer: { width: 40 },
  add: { marginTop: spacing.md, alignSelf: 'flex-start' },
  archived: { marginTop: spacing.xl },
});
