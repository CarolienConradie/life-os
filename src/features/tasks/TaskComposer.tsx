import React, { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useForm, Controller } from 'react-hook-form';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { Text } from '@/components/Text';
import { Input } from '@/components/Input';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { IconButton } from '@/components/IconButton';
import { AddCategorySheet } from '@/components/AddCategorySheet';
import { useTheme } from '@/hooks/useTheme';
import { useTasksStore } from '@/store/tasksStore';
import { useSettingsStore } from '@/store/settingsStore';
import { TASK_CATEGORIES, TASK_PRIORITIES, RECURRENCE_OPTIONS } from '@/constants/tasks';
import { zodResolver, taskSchema, todayISO, addDays } from '@/utils';
import type { Task, TaskCategory, TaskPriority, TaskRecurrence } from '@/types';

interface TaskComposerProps {
  visible: boolean;
  onClose: () => void;
  /** When provided, the composer edits this task instead of creating one. */
  task?: Task | null;
  /** Default a brand-new task's due date to today (e.g. quick-add from home). */
  defaultDueToday?: boolean;
}

interface FormValues {
  title: string;
  description: string;
}

const DUE_PRESETS = [
  { label: 'No date', value: undefined },
  { label: 'Today', value: todayISO() },
  { label: 'Tomorrow', value: addDays(todayISO(), 1) },
  { label: 'In a week', value: addDays(todayISO(), 7) },
] as const;

/** Bottom-sheet composer for creating or editing a task. */
export function TaskComposer({ visible, onClose, task, defaultDueToday }: TaskComposerProps) {
  const theme = useTheme();
  const add = useTasksStore((s) => s.add);
  const update = useTasksStore((s) => s.update);
  const customCats = useSettingsStore((s) => s.customTaskCategories);
  const addCustomCat = useSettingsStore((s) => s.addTaskCategory);
  const removeCustomCat = useSettingsStore((s) => s.removeTaskCategory);
  const editing = !!task;

  const [category, setCategory] = useState<TaskCategory | string>('personal');
  const [showAddCat, setShowAddCat] = useState(false);
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('none');
  const [due, setDue] = useState<string | undefined>(undefined);

  const { control, handleSubmit, reset, formState } = useForm<FormValues>({
    resolver: zodResolver(taskSchema.pick({ title: true, description: true })),
    defaultValues: { title: '', description: '' },
  });

  // Re-seed every time the sheet opens (the instance persists between opens).
  useEffect(() => {
    if (!visible) return;
    setCategory(task?.category ?? 'personal');
    setPriority(task?.priority ?? 'medium');
    setRecurrence(task?.recurrence ?? 'none');
    setDue(task ? task.dueDate : defaultDueToday ? todayISO() : undefined);
    reset({ title: task?.title ?? '', description: task?.description ?? '' });
  }, [visible, task, defaultDueToday, reset]);

  function close() {
    onClose();
  }

  async function onSubmit(values: FormValues) {
    if (editing && task) {
      await update(task.id, {
        title: values.title.trim(),
        description: values.description.trim() || undefined,
        category,
        priority,
        recurrence,
        dueDate: due,
      });
    } else {
      await add({
        title: values.title,
        description: values.description || undefined,
        category,
        priority,
        recurrence,
        dueDate: due,
      });
    }
    close();
  }

  return (
    <>
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} />
      <SafeAreaView edges={['bottom']} style={styles.sheetWrap} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: theme.colors.surface }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text variant="heading">{editing ? 'Edit task' : 'New task'}</Text>
            <IconButton icon="close" tone="soft" size={18} onPress={close} />
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.form}>
              <Controller
                control={control}
                name="title"
                render={({ field: { onChange, value, onBlur } }) => (
                  <Input
                    placeholder="What needs doing?"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    autoFocus={!editing}
                    error={formState.errors.title?.message}
                  />
                )}
              />
              <Controller
                control={control}
                name="description"
                render={({ field: { onChange, value, onBlur } }) => (
                  <Input
                    placeholder="Add detail (optional)"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    multiline
                  />
                )}
              />

              <Field label="Category">
                <View style={styles.chips}>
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
                    <View key={c.id} style={styles.customChipWrap}>
                      <Chip
                        label={c.label}
                        icon={c.icon as keyof typeof Ionicons.glyphMap}
                        tone={c.color}
                        selected={category === c.id}
                        onPress={() => setCategory(c.id as TaskCategory)}
                      />
                      <Pressable
                        onPress={() => {
                          if (category === c.id) setCategory('personal');
                          removeCustomCat(c.id);
                        }}
                        style={[styles.removeBtn, { backgroundColor: theme.colors.backgroundDim }]}
                      >
                        <Ionicons name="close" size={10} color={theme.colors.textMuted} />
                      </Pressable>
                    </View>
                  ))}
                  <Chip
                    label="Add"
                    icon="add-outline"
                    onPress={() => setShowAddCat(true)}
                  />
                </View>
              </Field>

              <Field label="Priority">
                <View style={styles.chips}>
                  {TASK_PRIORITIES.map((p) => (
                    <Chip
                      key={p.id}
                      label={p.label}
                      selected={priority === p.id}
                      tone={theme.colors[p.tone]}
                      onPress={() => setPriority(p.id)}
                    />
                  ))}
                </View>
              </Field>

              <Field label="Due">
                <View style={styles.chips}>
                  {DUE_PRESETS.map((o) => (
                    <Chip
                      key={o.label}
                      label={o.label}
                      selected={due === o.value}
                      onPress={() => setDue(o.value)}
                    />
                  ))}
                  <DatePickerChip value={due} onChange={setDue} />
                </View>
              </Field>

              <Field label="Repeat">
                <View style={styles.chips}>
                  {RECURRENCE_OPTIONS.map((r) => (
                    <Chip
                      key={r.id}
                      label={r.label}
                      icon={r.icon as keyof typeof Ionicons.glyphMap}
                      selected={recurrence === r.id}
                      onPress={() => setRecurrence(r.id)}
                    />
                  ))}
                </View>
              </Field>

              <Button
                label={editing ? 'Save changes' : 'Add task'}
                onPress={handleSubmit(onSubmit)}
                style={styles.submit}
              />
            </View>
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
    <AddCategorySheet
      visible={showAddCat}
      onClose={() => setShowAddCat(false)}
      onAdd={(cat) => {
        addCustomCat(cat);
        setCategory(cat.id as TaskCategory);
      }}
    />
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View>
      <Text variant="label" color="textMuted" style={styles.fieldLabel}>
        {label}
      </Text>
      {children}
    </View>
  );
}

function DatePickerChip({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  const theme = useTheme();
  const dateRef = useRef<TextInput>(null);
  const isCustom = value && !DUE_PRESETS.some((p) => p.value === value);

  if (Platform.OS === 'web') {
    return (
      <View style={{ position: 'relative' }}>
        <Chip
          label={isCustom ? value : 'Pick date'}
          icon="calendar-outline"
          selected={!!isCustom}
          onPress={() => {
            const el = dateRef.current as any;
            if (el?.showPicker) el.showPicker();
            else el?.focus?.();
          }}
        />
        <TextInput
          ref={dateRef}
          style={styles.hiddenDateInput}
          value={value ?? ''}
          onChange={(e: any) => {
            const val = e.target?.value ?? e.nativeEvent?.text;
            if (val) onChange(val);
          }}
          {...({ type: 'date' } as any)}
        />
      </View>
    );
  }

  return (
    <Chip
      label={isCustom ? value : 'Pick date'}
      icon="calendar-outline"
      selected={!!isCustom}
      onPress={() => onChange(todayISO())}
    />
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20,18,15,0.35)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 16,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#0000001A',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  form: { gap: 16, paddingBottom: 12 },
  fieldLabel: { marginBottom: 8, marginLeft: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  submit: { marginTop: 4 },
  customChipWrap: { position: 'relative' },
  removeBtn: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hiddenDateInput: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 1,
    height: 1,
    opacity: 0,
    overflow: 'hidden',
  },
});
