import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { AddCategorySheet } from '@/components/AddCategorySheet';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { DatePicker } from '@/components/DatePicker';
import { DurationPicker } from '@/components/DurationPicker';
import { Input } from '@/components/Input';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { TimePicker } from '@/components/TimePicker';
import { RECURRENCE_OPTIONS, TASK_CATEGORIES, TASK_PRIORITIES } from '@/constants/tasks';
import { radius, spacing } from '@/constants/theme';
import { TagInput } from '@/features/tasks/TagInput';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore } from '@/store/settingsStore';
import { selectAllTags, useTasksStore } from '@/store/tasksStore';
import type { Task, TaskCategory, TaskPriority, TaskRecurrence } from '@/types';
import {
  addDays,
  anchorDayFor,
  confirmDialog,
  DAY_PARTS,
  isDayPart,
  isRecurring,
  taskSchema,
  todayISO,
  zodResolver,
} from '@/utils';

import { type RecurrenceScope, RecurrenceScopeSheet } from './RecurrenceScopeSheet';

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

/** Bottom-sheet composer for creating or editing a task. */
export function TaskComposer({ visible, onClose, task, defaultDueToday }: TaskComposerProps) {
  const theme = useTheme();
  const add = useTasksStore((s) => s.add);
  const update = useTasksStore((s) => s.update);
  const updateOccurrence = useTasksStore((s) => s.updateOccurrence);
  // Held while the recurring-scope sheet is open.
  const [pendingPayload, setPendingPayload] = useState<Parameters<typeof add>[0] | null>(null);
  const remove = useTasksStore((s) => s.remove);
  const customCats = useSettingsStore((s) => s.customTaskCategories);
  const addCustomCat = useSettingsStore((s) => s.addTaskCategory);
  const removeCustomCat = useSettingsStore((s) => s.removeTaskCategory);
  const editing = !!task;

  const [category, setCategory] = useState<TaskCategory | string>('personal');
  const [showAddCat, setShowAddCat] = useState(false);
  const [priority, setPriority] = useState<TaskPriority>('none');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('none');
  const [recurrenceDays, setRecurrenceDays] = useState<number[]>([1, 3, 5]);
  const [due, setDue] = useState<string | undefined>(undefined);
  const [dueTime, setDueTime] = useState<string | undefined>(undefined);
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(false);
  const [tags, setTags] = useState<string[]>([]);
  const [estimate, setEstimate] = useState<number | undefined>(undefined);
  const tagSuggestions = useTasksStore(selectAllTags);
  // A reminder needs an exact HH:mm — a day part like "Morning" has no time to
  // fire, so it schedules loose but never nudges.
  const hasConcreteTime = !!dueTime && !isDayPart(dueTime);

  // Computed on each open (not at module load) so "Today"/"Tomorrow" stay
  // correct in a long-lived session that crosses midnight.
  const duePresets = useMemo(
    () => [
      { label: 'No date', value: undefined as string | undefined },
      { label: 'Today', value: todayISO() },
      { label: 'Tomorrow', value: addDays(todayISO(), 1) },
      { label: 'In a week', value: addDays(todayISO(), 7) },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visible],
  );

  const { control, handleSubmit, reset, formState } = useForm<FormValues>({
    resolver: zodResolver(taskSchema.pick({ title: true, description: true })),
    defaultValues: { title: '', description: '' },
  });

  // Re-seed every time the sheet opens (the instance persists between opens).
  useEffect(() => {
    if (!visible) return;
    setCategory(task?.category ?? 'personal');
    setPriority(task?.priority ?? 'none');
    setRecurrence(task?.recurrence ?? 'none');
    setRecurrenceDays(task?.recurrenceDays ?? [1, 3, 5]);
    setDue(task ? task.dueDate : todayISO());
    setDueTime(task?.dueTime ?? undefined);
    setReminderEnabled(!!task?.reminderEnabled);
    setTags(task?.tags ?? []);
    setEstimate(task?.estimateMinutes);
    reset({ title: task?.title ?? '', description: task?.description ?? '' });
  }, [visible, task, defaultDueToday, reset]);

  function close() {
    onClose();
  }

  function confirmDelete() {
    if (!task) return;
    const doDelete = async () => {
      await remove(task.id);
      close();
    };
    void confirmDialog({
      title: 'Delete task',
      message: `Delete "${task.title}"? This can't be undone.`,
      confirmLabel: 'Delete',
      destructive: true,
    }).then((ok) => {
      if (ok) doDelete();
    });
  }

  function onSubmit(values: FormValues) {
    const payload = {
      title: values.title.trim(),
      description: values.description.trim() || undefined,
      category,
      priority,
      recurrence,
      recurrenceDays: recurrence === 'custom' ? recurrenceDays : undefined,
      // Capture the intended day-of-month so monthly/quarterly/yearly rolls
      // clamp to it instead of drifting (e.g. the 31st staying the 31st).
      recurrenceAnchorDay: anchorDayFor(recurrence, due),
      dueDate: due,
      dueTime: dueTime || undefined,
      reminderEnabled,
      tags,
      estimateMinutes: estimate,
    };
    // Close the sheet immediately — the underlying stores apply optimistically
    // to local state and cache, so the UI reflects the change right away.
    // Any Supabase round-trip happens in the background.
    if (editing && task) {
      // Editing a repeating task is ambiguous — ask before writing, since
      // saving to the task itself rewrites every future occurrence.
      if (isRecurring(task.recurrence)) {
        setPendingPayload(payload);
        return;
      }
      close();
      void update(task.id, payload);
      return;
    }
    close();
    void add(payload);
  }

  function applyScope(scope: RecurrenceScope) {
    if (!task || !pendingPayload) return;
    if (scope === 'series') {
      void update(task.id, pendingPayload);
    } else {
      // Only the fields an occurrence may diverge on; recurrence and due date
      // belong to the series.
      void updateOccurrence(task.id, task.dueDate ?? todayISO(), {
        title: pendingPayload.title,
        description: pendingPayload.description,
        dueTime: pendingPayload.dueTime,
        estimateMinutes: pendingPayload.estimateMinutes,
        priority: pendingPayload.priority,
        category: pendingPayload.category,
      });
    }
    setPendingPayload(null);
    close();
  }

  return (
    <>
      <SheetOrModal
        visible={visible}
        onClose={close}
        title={editing ? 'Edit task' : 'New task'}
        headerRight={
          editing ? (
            <Pressable
              onPress={confirmDelete}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Delete task"
              style={({ pressed }) => [
                styles.deleteBtn,
                { backgroundColor: theme.colors.dangerSoft },
                pressed && { opacity: 0.75 },
              ]}
            >
              <Ionicons name="trash-outline" size={16} color={theme.colors.danger} />
            </Pressable>
          ) : undefined
        }
        footer={
          <Button
            label={editing ? 'Save changes' : 'Add task'}
            onPress={handleSubmit(onSubmit)}
            testID="task-composer-submit"
          />
        }
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ maxHeight: 520 }}
        >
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
                  testID="task-composer-title"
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

            <Field label="Tags · optional">
              <TagInput value={tags} onChange={setTags} suggestions={tagSuggestions} />
            </Field>

            <Field label="Time estimate · optional">
              <DurationPicker value={estimate} onChange={setEstimate} />
            </Field>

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
                <Chip label="Add" icon="add-outline" onPress={() => setShowAddCat(true)} />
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
                {duePresets.map((o) => (
                  <Chip
                    key={o.label}
                    label={o.label}
                    selected={due === o.value}
                    onPress={() => setDue(o.value)}
                  />
                ))}
              </View>
              <View style={styles.datePickerWrap}>
                <DatePicker value={due} onChange={setDue} label="Pick a specific date" />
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
                <Chip
                  label="Custom days"
                  icon="calendar-outline"
                  selected={recurrence === 'custom'}
                  onPress={() => setRecurrence('custom')}
                />
              </View>
              {recurrence === 'custom' && (
                <View style={[styles.chips, { marginTop: spacing.sm }]}>
                  {[
                    { d: 1, label: 'Mon' },
                    { d: 2, label: 'Tue' },
                    { d: 3, label: 'Wed' },
                    { d: 4, label: 'Thu' },
                    { d: 5, label: 'Fri' },
                    { d: 6, label: 'Sat' },
                    { d: 0, label: 'Sun' },
                  ].map((w) => (
                    <Chip
                      key={w.d}
                      label={w.label}
                      selected={recurrenceDays.includes(w.d)}
                      onPress={() =>
                        setRecurrenceDays((prev) =>
                          prev.includes(w.d)
                            ? prev.filter((x) => x !== w.d)
                            : [...prev, w.d].sort(),
                        )
                      }
                    />
                  ))}
                </View>
              )}
            </Field>

            <Field label="Time · optional">
              <View style={styles.chips}>
                <Chip label="No time" selected={!dueTime} onPress={() => setDueTime(undefined)} />
                {DAY_PARTS.map((d) => (
                  <Chip
                    key={d.id}
                    label={d.label}
                    icon={d.icon as keyof typeof Ionicons.glyphMap}
                    selected={dueTime === d.id}
                    onPress={() => setDueTime(d.id)}
                  />
                ))}
              </View>
              <View style={styles.datePickerWrap}>
                <TimePicker
                  value={isDayPart(dueTime) ? undefined : dueTime}
                  onChange={setDueTime}
                  label="Set a specific time"
                />
              </View>
            </Field>

            <View style={styles.reminderRow}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">Reminder</Text>
                <Text variant="caption" color="textMuted">
                  {hasConcreteTime
                    ? 'Nudge me at the time above'
                    : 'Pick a specific time to enable'}
                </Text>
              </View>
              <Switch
                // The row's two lines of text are separate nodes, so a screen
                // reader reaches the switch itself with nothing but "switch,
                // off" — including no explanation of why it can't be turned on.
                accessibilityLabel="Reminder"
                accessibilityHint={
                  hasConcreteTime
                    ? 'Nudge me at the time above'
                    : 'Pick a specific time to enable this'
                }
                // A reminder needs a concrete time to fire; without one the
                // scheduler silently no-ops. Disable the toggle until an exact
                // time is set (a day part like "Morning" is not a time).
                disabled={!hasConcreteTime}
                value={reminderEnabled && hasConcreteTime}
                onValueChange={setReminderEnabled}
                trackColor={{ true: theme.colors.accent, false: theme.colors.border }}
                thumbColor={theme.colors.surface}
              />
            </View>
          </View>
        </ScrollView>
      </SheetOrModal>
      <AddCategorySheet
        visible={showAddCat}
        onClose={() => setShowAddCat(false)}
        onAdd={(cat) => {
          addCustomCat(cat);
          setCategory(cat.id as TaskCategory);
        }}
      />
      <RecurrenceScopeSheet
        date={pendingPayload && task ? (task.dueDate ?? todayISO()) : null}
        title={task ? `Edit “${task.title}”` : undefined}
        onClose={() => setPendingPayload(null)}
        onPick={applyScope}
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

const styles = StyleSheet.create({
  reminderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  form: { gap: spacing.lg, paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
  deleteBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldLabel: { marginBottom: spacing.sm, marginLeft: spacing['2xs'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  datePickerWrap: { marginTop: spacing.sm },
  customChipWrap: { position: 'relative' },
  removeBtn: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 16,
    height: 16,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
