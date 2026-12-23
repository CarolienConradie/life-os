import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { Pressable } from '@/components/Pressable';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { colorName, HABIT_COLORS } from '@/constants/prompts';
import { INPUT_FONT_SIZE, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { useUndoStore } from '@/store/undoStore';

import type { TaskList } from './taskLists';
import { taskCount } from './taskUndo';

interface ListEditSheetProps {
  list: TaskList | null;
  onClose: () => void;
  /** After the list is deleted, off its page. */
  onDeleted?: () => void;
}

/**
 * Changing a list (item 12): its name, its colour, its sections, and whether
 * it's archived: a built-in too, kept on the account as you've changed it.
 * Your own lists can also be deleted; their tasks keep it, and Undo brings it
 * back.
 */
export function ListEditSheet({ list, onClose, onDeleted }: ListEditSheetProps) {
  const theme = useTheme();
  const updateTaskList = useSettingsStore((s) => s.updateTaskList);
  const removeTaskCategory = useSettingsStore((s) => s.removeTaskCategory);
  const addTaskCategory = useSettingsStore((s) => s.addTaskCategory);
  const customTaskCategories = useSettingsStore((s) => s.customTaskCategories);
  const tasks = useTasksStore((s) => s.tasks);
  const [name, setName] = useState('');
  const [color, setColor] = useState('');
  // Each section with the name it opened with, so a rename takes its tasks along.
  const [sections, setSections] = useState<{ from?: string; name: string }[]>([]);
  const updateTask = useTasksStore((s) => s.update);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (!list) return;
    setName(list.label);
    setColor(list.color);
    setSections(list.sections.map((name) => ({ from: name, name })));
    setDraft('');
  }, [list]);

  if (!list) return null;

  function save() {
    if (!list) return;
    const kept = sections.map((s) => ({ ...s, name: s.name.trim() })).filter((s) => s.name);
    updateTaskList(list.id, {
      label: name.trim() || list.label,
      color,
      sections: [...new Set(kept.map((s) => s.name))],
    });
    // Its tasks follow: a renamed section's to the new name, a removed one's to
    // none.
    const renamed = new Map(kept.filter((s) => s.from).map((s) => [s.from!, s.name]));
    for (const t of tasks) {
      if (t.category !== list.id || !t.section || !list.sections.includes(t.section)) continue;
      const to = renamed.get(t.section);
      if (to !== t.section) void updateTask(t.id, { section: to });
    }
    onClose();
  }

  function addSection() {
    const name = draft.trim();
    if (!name || sections.some((s) => s.name === name)) return;
    setSections([...sections, { name }]);
    setDraft('');
  }

  function remove() {
    if (!list) return;
    const entry = customTaskCategories.find((c) => c.id === list.id);
    if (!entry) return;
    const using = tasks.filter((t) => t.category === list.id).length;
    removeTaskCategory(list.id);
    useUndoStore
      .getState()
      .push(
        using > 0
          ? `Deleted “${list.label}” · ${taskCount(using)} keep it as Custom`
          : `Deleted “${list.label}”`,
        () => addTaskCategory(entry),
      );
    onClose();
    onDeleted?.();
  }

  return (
    <SheetOrModal
      visible={!!list}
      onClose={onClose}
      title={`Edit “${list.label}”`}
      scroll
      footer={<Button label="Save" onPress={save} />}
    >
      <View style={styles.body}>
        <Input
          value={name}
          onChangeText={setName}
          placeholder="List name"
          accessibilityLabel="List name"
        />

        <Text variant="label" color="textMuted">
          Colour
        </Text>
        <View style={styles.colors}>
          {HABIT_COLORS.map((c) => (
            <Pressable
              key={c}
              onPress={() => setColor(c)}
              accessibilityRole="button"
              accessibilityLabel={`Colour: ${colorName(c)}`}
              accessibilityState={{ selected: color === c }}
              aria-pressed={color === c}
              style={[
                styles.swatch,
                {
                  backgroundColor: c,
                  borderColor: color === c ? theme.colors.text : 'transparent',
                },
              ]}
            />
          ))}
        </View>

        <Text variant="label" color="textMuted">
          Sections
        </Text>
        <Text variant="caption" color="textMuted">
          Headings in the list, in this order. A task with none sits at the top.
        </Text>
        {sections.map((s, i) => (
          <View key={i} style={styles.section}>
            <Ionicons name="albums-outline" size={15} color={theme.colors.textFaint} />
            <TextInput
              value={s.name}
              onChangeText={(text) =>
                setSections(sections.map((x, j) => (j === i ? { ...x, name: text } : x)))
              }
              style={[styles.sectionInput, { color: theme.colors.text }]}
              accessibilityLabel={`Section ${i + 1}`}
            />
            <Pressable
              onPress={() => setSections(sections.filter((_, j) => j !== i))}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Remove section ${s.name}`}
            >
              <Ionicons name="close-circle" size={18} color={theme.colors.textFaint} />
            </Pressable>
          </View>
        ))}
        <Input
          value={draft}
          onChangeText={setDraft}
          placeholder="Add a section…"
          icon="add-circle-outline"
          returnKeyType="done"
          onSubmitEditing={addSection}
          blurOnSubmit={false}
          accessibilityLabel="Add a section"
        />

        <View style={styles.danger}>
          <Button
            label={list.archived ? 'Bring it back' : 'Archive'}
            icon={list.archived ? 'arrow-undo-outline' : 'archive-outline'}
            variant="ghost"
            onPress={() => {
              updateTaskList(list.id, { archived: !list.archived });
              onClose();
            }}
          />
          {!list.builtIn && (
            <Button label="Delete list" icon="trash-outline" variant="ghost" onPress={remove} />
          )}
        </View>
        <Text variant="caption" color="textMuted">
          {list.archived
            ? 'Archived: off the lists and the form. Its tasks are kept.'
            : 'Archiving takes it off the lists and the form; its tasks are kept.'}
        </Text>
      </View>
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, gap: spacing.md },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  swatch: { width: 32, height: 32, borderRadius: radius.full, borderWidth: 2 },
  section: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] },
  sectionInput: { flex: 1, fontSize: INPUT_FONT_SIZE, paddingVertical: spacing.xs },
  danger: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
});
