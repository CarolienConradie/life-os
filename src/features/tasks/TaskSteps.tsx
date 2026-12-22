import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Checkbox } from '@/components/Checkbox';
import { Input } from '@/components/Input';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useTasksStore } from '@/store/tasksStore';
import type { ISODateString, Task } from '@/types';
import { isStepDone, stepProgress } from '@/utils';

import { stepToTaskWithUndo } from './taskUndo';

interface TaskStepsProps {
  task: Task;
  /** The day the steps are ticked for — `stepDay`. */
  day: ISODateString;
  /** Whether the task itself is done for `day`: then nothing is offered. */
  finished: boolean;
  /** Finish the task, offered once every step is done. */
  onFinish: () => void;
  /** The page's fuller list: add a step, and make one a task of its own. */
  full?: boolean;
}

/**
 * A task's steps, to tick where you are: opened out under its row, or on its
 * page. Ticking the last one never finishes the task — it asks. The first
 * steps did finish a one-off on their own, and could only be ticked two taps
 * deep, inside the edit form or the page.
 */
export function TaskSteps({ task, day, finished, onFinish, full = false }: TaskStepsProps) {
  const theme = useTheme();
  const toggleStep = useTasksStore((s) => s.toggleStep);
  const addStep = useTasksStore((s) => s.addStep);
  const [draft, setDraft] = useState('');
  const steps = task.steps ?? [];
  const { done, total } = stepProgress(task, day);
  const allDone = total > 0 && done === total;

  function submit() {
    if (!draft.trim()) return;
    void addStep(task.id, draft);
    setDraft('');
  }

  return (
    <View style={[styles.wrap, !full && styles.compact]}>
      {steps.map((step) => {
        const checked = isStepDone(task, step, day);
        return (
          <View key={step.id} style={styles.step}>
            <Checkbox
              checked={checked}
              onToggle={() => void toggleStep(task.id, step.id, day)}
              size={20}
              color={theme.colors.accent}
              accessibilityLabel={`Step: ${step.title}`}
            />
            <Text
              variant={full ? 'body' : 'caption'}
              style={[
                styles.stepTitle,
                { color: checked ? theme.colors.textMuted : theme.colors.textSecondary },
                checked && { textDecorationLine: 'line-through' },
              ]}
            >
              {step.title}
            </Text>
            {full && (
              <Pressable
                onPress={() => void stepToTaskWithUndo(task.id, step.id)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Make “${step.title}” a task of its own`}
                style={({ pressed }) => [styles.promote, pressed && { opacity: 0.6 }]}
              >
                <Ionicons name="arrow-redo-outline" size={16} color={theme.colors.textFaint} />
              </Pressable>
            )}
          </View>
        );
      })}

      {/* The decision stays yours: the last step offers, it never finishes. */}
      {allDone && !finished && (
        <View style={[styles.offer, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="checkmark-done-outline" size={16} color={theme.colors.accentDeep} />
          <Text variant="caption" color="textSecondary" style={{ flex: 1 }}>
            All steps done
          </Text>
          <Pressable
            onPress={onFinish}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Finish ${task.title}`}
          >
            <Text variant="caption" color="accentDeep" style={{ fontWeight: '700' }}>
              Finish the task
            </Text>
          </Pressable>
        </View>
      )}

      {full && (
        <Input
          value={draft}
          onChangeText={setDraft}
          placeholder="Add a step…"
          icon="add-circle-outline"
          returnKeyType="done"
          onSubmitEditing={submit}
          blurOnSubmit={false}
          accessibilityLabel="Add a step"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  // Under the row's title, past its checkbox.
  compact: { paddingLeft: spacing['6xl'], paddingRight: spacing.md, paddingBottom: spacing.md },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  stepTitle: { flex: 1 },
  promote: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  offer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    marginTop: spacing.xs,
  },
});
