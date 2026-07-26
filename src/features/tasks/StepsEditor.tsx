import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Checkbox } from '@/components/Checkbox';
import { Input } from '@/components/Input';
import { Text } from '@/components/Text';
import { useTheme } from '@/hooks/useTheme';
import type { TaskStep } from '@/types';
import { createId } from '@/utils';

interface StepsEditorProps {
  value: TaskStep[];
  onChange: (steps: TaskStep[]) => void;
}

/**
 * Editable list of subtasks ("steps"), used in the task composer. Each row is a
 * checkbox + inline-editable title + remove button, with an "add step" field at
 * the bottom. Fully controlled so the parent owns the array and submits it.
 */
export function StepsEditor({ value, onChange }: StepsEditorProps) {
  const theme = useTheme();
  const [draft, setDraft] = useState('');

  const addStep = () => {
    const title = draft.trim();
    if (!title) return;
    onChange([...value, { id: createId('step'), title, completed: false }]);
    setDraft('');
  };

  const toggle = (id: string) =>
    onChange(value.map((s) => (s.id === id ? { ...s, completed: !s.completed } : s)));

  const rename = (id: string, title: string) =>
    onChange(value.map((s) => (s.id === id ? { ...s, title } : s)));

  const remove = (id: string) => onChange(value.filter((s) => s.id !== id));

  const done = value.filter((s) => s.completed).length;

  return (
    <View style={styles.wrap}>
      {value.length > 0 && (
        <Text variant="caption" color="textFaint">
          {done}/{value.length} done
        </Text>
      )}
      {value.map((step) => (
        <View key={step.id} style={styles.row}>
          <Checkbox checked={step.completed} onToggle={() => toggle(step.id)} />
          <TextInput
            value={step.title}
            onChangeText={(t) => rename(step.id, t)}
            style={[
              styles.stepInput,
              {
                color: step.completed ? theme.colors.textFaint : theme.colors.text,
                textDecorationLine: step.completed ? 'line-through' : 'none',
              },
            ]}
            placeholder="Step"
            placeholderTextColor={theme.colors.textFaint}
          />
          <Pressable
            onPress={() => remove(step.id)}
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
        onSubmitEditing={addStep}
        blurOnSubmit={false}
        accessibilityLabel="Add a step"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepInput: { flex: 1, fontSize: 15, paddingVertical: 4 },
});
