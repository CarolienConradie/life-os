import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Checkbox } from '@/components/Checkbox';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { HABIT_CATEGORY_BY_ID } from '@/constants/habits';
import { CATEGORY_BY_ID } from '@/constants/tasks';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { selectGoalById, useGoalsStore } from '@/store/goalsStore';
import { selectActiveHabits, useHabitsStore } from '@/store/habitsStore';
import { useTasksStore } from '@/store/tasksStore';

interface LinkPickerSheetProps {
  visible: boolean;
  goalId: string;
  type: 'task' | 'habit';
  onClose: () => void;
}

/** Connect existing tasks or habits to a goal. */
export function LinkPickerSheet({ visible, goalId, type, onClose }: LinkPickerSheetProps) {
  const theme = useTheme();
  const goal = useGoalsStore(selectGoalById(goalId));
  const toggleTask = useGoalsStore((s) => s.toggleLinkedTask);
  const toggleHabit = useGoalsStore((s) => s.toggleLinkedHabit);
  const tasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore(selectActiveHabits);

  const linkedTasks = goal?.linkedTaskIds ?? [];
  const linkedHabits = goal?.linkedHabitIds ?? [];

  // Tasks: open ones, plus any already linked (so they can be unlinked).
  const taskOptions = tasks.filter((t) => !t.completed || linkedTasks.includes(t.id));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        onPress={onClose}
      />
      <SafeAreaView edges={['bottom']} style={styles.sheetWrap} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: theme.colors.surface }]}>
          <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
          <View style={styles.header}>
            <Text variant="heading">Link {type === 'task' ? 'tasks' : 'habits'}</Text>
            <IconButton
              icon="close"
              tone="soft"
              size={18}
              onPress={onClose}
              accessibilityLabel="Close"
            />
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={styles.scroll}>
            {type === 'task' ? (
              taskOptions.length === 0 ? (
                <EmptyState
                  icon="checkmark-circle-outline"
                  title="No open tasks"
                  message="Create a task, then link it to this goal."
                />
              ) : (
                taskOptions.map((task) => {
                  const linked = linkedTasks.includes(task.id);
                  const cat = CATEGORY_BY_ID[task.category] ?? {
                    label: task.category,
                    color: theme.colors.accent,
                  };
                  return (
                    <Pressable
                      key={task.id}
                      style={styles.row}
                      onPress={() => toggleTask(goalId, task.id)}
                    >
                      <Checkbox
                        checked={linked}
                        onToggle={() => toggleTask(goalId, task.id)}
                        color={cat.color}
                        accessibilityLabel={`Link ${task.title} to this goal`}
                      />
                      <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>
                        {task.title}
                      </Text>
                      <View style={[styles.dot, { backgroundColor: cat.color }]} />
                    </Pressable>
                  );
                })
              )
            ) : habits.length === 0 ? (
              <EmptyState
                icon="repeat-outline"
                title="No habits yet"
                message="Create a habit, then link it to this goal."
              />
            ) : (
              habits.map((habit) => {
                const linked = linkedHabits.includes(habit.id);
                const accent =
                  habit.color || HABIT_CATEGORY_BY_ID[habit.category]?.color || theme.colors.accent;
                return (
                  <Pressable
                    key={habit.id}
                    style={styles.row}
                    onPress={() => toggleHabit(goalId, habit.id)}
                  >
                    <Checkbox
                      checked={linked}
                      onToggle={() => toggleHabit(goalId, habit.id)}
                      color={accent}
                      accessibilityLabel={`Link ${habit.name} to this goal`}
                    />
                    <Ionicons
                      name={(habit.icon as keyof typeof Ionicons.glyphMap) ?? 'sparkles-outline'}
                      size={16}
                      color={accent}
                    />
                    <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>
                      {habit.name}
                    </Text>
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '80%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing['sm+'],
    paddingBottom: spacing.lg,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.full,
    // colour applied inline from the theme (see the handle View)
    marginBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  scroll: { flexGrow: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  dot: { width: 8, height: 8, borderRadius: radius.full },
});
