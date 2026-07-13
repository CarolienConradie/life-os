import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { Divider } from '@/components/Divider';
import { EmptyState } from '@/components/EmptyState';
import { Input } from '@/components/Input';
import { Screen } from '@/components/Screen';
import { SegmentedControl } from '@/components/SegmentedControl';
import { Text } from '@/components/Text';
import { SORT_OPTIONS, TASK_CATEGORIES, type TaskSortKey } from '@/constants/tasks';
import {
  buildSections,
  type CategoryFilter,
  RescheduleSheet,
  TaskComposer,
  TaskRow,
  type TaskView,
} from '@/features';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import type { Task } from '@/types';
import { animateLayout } from '@/utils';

const SECTION_TONE: Record<
  NonNullable<ReturnType<typeof buildSections>[number]['accent']>,
  'danger' | 'textMuted'
> = {
  danger: 'danger',
  accent: 'textMuted',
  muted: 'textMuted',
};

export function TasksScreen() {
  const theme = useTheme();
  const tasks = useTasksStore((s) => s.tasks);
  const toggle = useTasksStore((s) => s.toggle);
  const remove = useTasksStore((s) => s.remove);
  const reschedule = useTasksStore((s) => s.reschedule);
  const customCats = useSettingsStore((s) => s.customTaskCategories);

  const [view, setView] = useState<TaskView>('today');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [sort, setSort] = useState<TaskSortKey>('due');
  const [search, setSearch] = useState('');
  const [composer, setComposer] = useState<{ open: boolean; task: Task | null }>({
    open: false,
    task: null,
  });
  const [rescheduleTask, setRescheduleTask] = useState<Task | null>(null);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tasks;
    return tasks.filter(
      (t) => t.title.toLowerCase().includes(q) || (t.description ?? '').toLowerCase().includes(q),
    );
  }, [tasks, search]);
  const sections = useMemo(
    () => buildSections(filteredTasks, view, category, sort),
    [filteredTasks, view, category, sort],
  );
  const hasAny = sections.some((s) => s.data.length > 0);
  const openCount = tasks.filter((t) => !t.completed).length;

  function handleToggle(id: string) {
    animateLayout();
    toggle(id);
  }

  function confirmDelete(task: Task) {
    Alert.alert('Delete task', `Remove “${task.title}”?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          animateLayout();
          remove(task.id);
        },
      },
    ]);
  }

  function onPickReschedule(dueDate?: string) {
    if (!rescheduleTask) return;
    animateLayout();
    reschedule(rescheduleTask.id, dueDate);
  }

  function openSort() {
    Alert.alert('Sort by', undefined, [
      ...SORT_OPTIONS.map((o) => ({
        text: o.id === sort ? `✓ ${o.label}` : o.label,
        onPress: () => setSort(o.id),
      })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

  const currentSortLabel = SORT_OPTIONS.find((o) => o.id === sort)?.label ?? 'Sort';

  return (
    <Screen scroll>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text variant="title">Tasks</Text>
          <Text variant="body" color="textMuted">
            {openCount === 0 ? 'All clear' : `${openCount} open`}
          </Text>
        </View>
        <Pressable
          onPress={() => setComposer({ open: true, task: null })}
          style={[styles.addBtn, { backgroundColor: theme.colors.primary }]}
          accessibilityRole="button"
          accessibilityLabel="Add task"
        >
          <Ionicons name="add" size={24} color={theme.colors.onPrimary} />
        </Pressable>
      </View>

      {/* Search */}
      <View style={styles.searchWrap}>
        <Input value={search} onChangeText={setSearch} placeholder="Search tasks…" />
      </View>

      {/* View switch */}
      <View style={styles.segment}>
        <SegmentedControl<TaskView>
          value={view}
          onChange={setView}
          segments={[
            { value: 'today', label: 'Today' },
            { value: 'upcoming', label: 'Upcoming' },
            { value: 'all', label: 'All' },
          ]}
        />
      </View>

      {/* Category filter + sort */}
      <View style={styles.controls}>
        <View style={styles.filterScrollWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            <Chip label="All" selected={category === 'all'} onPress={() => setCategory('all')} />
            {TASK_CATEGORIES.map((c) => (
              <Chip
                key={c.id}
                label={c.label}
                icon={c.icon as keyof typeof Ionicons.glyphMap}
                tone={c.color}
                selected={category === c.id}
                onPress={() => setCategory(c.id)}
              />
            ))}
            {customCats.map((c) => (
              <Chip
                key={c.id}
                label={c.label}
                icon={c.icon as keyof typeof Ionicons.glyphMap}
                tone={c.color}
                selected={category === c.id}
                onPress={() => setCategory(c.id as any)}
              />
            ))}
          </ScrollView>
        </View>
        <Pressable
          onPress={openSort}
          style={[
            styles.sortBtn,
            { borderColor: theme.colors.border, backgroundColor: theme.colors.background },
          ]}
        >
          <Ionicons name="swap-vertical-outline" size={15} color={theme.colors.textSecondary} />
          <Text variant="caption" color="textSecondary" style={{ fontWeight: '600' }}>
            {currentSortLabel}
          </Text>
        </Pressable>
      </View>

      {/* Sections */}
      {!hasAny ? (
        <EmptyState
          icon={view === 'today' ? 'cafe-outline' : 'calendar-outline'}
          title="A clear slate"
          message={
            category === 'all'
              ? 'Nothing here yet. Capture what’s on your mind — small steps, gently.'
              : 'No tasks in this category for this view.'
          }
          actionLabel="Add a task"
          onAction={() => setComposer({ open: true, task: null })}
        />
      ) : (
        sections.map((section) => (
          <View key={section.key} style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text
                variant="label"
                color={section.accent ? SECTION_TONE[section.accent] : 'textMuted'}
              >
                {section.title}
              </Text>
              {section.subtitle && (
                <Text variant="label" color="textFaint">
                  {section.subtitle}
                </Text>
              )}
            </View>

            {section.data.length === 0 ? (
              <Text variant="caption" color="textFaint" style={styles.emptyDay}>
                {section.key === 'today' ? 'Nothing left for today' : 'Nothing planned'}
              </Text>
            ) : (
              <Card padding={4} style={styles.listCard}>
                {section.data.map((task, i) => (
                  <View key={task.id}>
                    {i > 0 && <Divider />}
                    <TaskRow
                      task={task}
                      onToggle={() => handleToggle(task.id)}
                      onPress={() => setComposer({ open: true, task })}
                      onEdit={() => setComposer({ open: true, task })}
                      onDelete={() => confirmDelete(task)}
                      onReschedule={() => setRescheduleTask(task)}
                    />
                  </View>
                ))}
              </Card>
            )}
          </View>
        ))
      )}

      <TaskComposer
        visible={composer.open}
        task={composer.task}
        onClose={() => setComposer({ open: false, task: null })}
      />
      <RescheduleSheet
        task={rescheduleTask}
        onClose={() => setRescheduleTask(null)}
        onPick={onPickReschedule}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    marginBottom: 16,
  },
  addBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segment: { marginBottom: 14 },
  searchWrap: { marginBottom: 12 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  filterScrollWrap: { flex: 1, minWidth: 0 },
  filterRow: { gap: 8, paddingRight: 8 },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  section: { marginTop: 16, gap: 8 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginLeft: 4,
  },
  listCard: { paddingHorizontal: 8, overflow: 'hidden' },
  emptyDay: { marginLeft: 4, paddingVertical: 6 },
});
