import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Input } from '@/components/Input';
import { Pressable } from '@/components/Pressable';
import { INPUT_FONT_SIZE, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { TaskStep } from '@/types';
import { createId } from '@/utils';

interface StepsEditorProps {
  value: TaskStep[];
  onChange: (steps: TaskStep[]) => void;
}

/**
 * The form's steps: rename, remove, add. Ticking them is for the row and the
 * page, where the work is: a step keeps whatever ticks it has while edited.
 */
export function StepsEditor({ value, onChange }: StepsEditorProps) {
  const theme = useTheme();
  const [draft, setDraft] = useState('');

  function add() {
    const title = draft.trim();
    if (!title) return;
    onChange([...value, { id: createId('step'), title }]);
    setDraft('');
  }

  return (
    <View style={styles.wrap}>
      {value.map((step, i) => (
        <View key={step.id} style={styles.row}>
          <Ionicons name="ellipse-outline" size={14} color={theme.colors.textFaint} />
          <TextInput
            value={step.title}
            onChangeText={(title) =>
              onChange(value.map((s) => (s.id === step.id ? { ...s, title } : s)))
            }
            style={[styles.title, { color: theme.colors.text }]}
            placeholder="Step"
            placeholderTextColor={theme.colors.textMuted}
            accessibilityLabel={`Step ${i + 1}`}
          />
          <Pressable
            onPress={() => onChange(value.filter((s) => s.id !== step.id))}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Remove step ${step.title}`}
          >
            <Ionicons name="close-circle" size={18} color={theme.colors.textFaint} />
          </Pressable>
        </View>
      ))}
      <Input
        value={draft}
        onChangeText={setDraft}
        placeholder="Add a step…"
        icon="add-circle-outline"
        returnKeyType="done"
        onSubmitEditing={add}
        blurOnSubmit={false}
        accessibilityLabel="Add a step"
      />
    </View>
  );
}

/** Trimmed, with blank ones dropped: an emptied row never saves. Undefined
 *  when none are left. */
export function cleanSteps(steps: TaskStep[]): TaskStep[] | undefined {
  const kept = steps
    .map((s) => ({ ...s, title: s.title.trim() }))
    .filter((s) => s.title.length > 0);
  return kept.length > 0 ? kept : undefined;
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] },
  title: { flex: 1, fontSize: INPUT_FONT_SIZE, paddingVertical: spacing.xs },
});
