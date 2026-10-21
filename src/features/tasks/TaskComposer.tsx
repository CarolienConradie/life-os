import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { TASK_CATEGORIES, TASK_PRIORITIES } from '@/constants/tasks';
import { radius, spacing } from '@/constants/theme';
import { TagInput } from '@/features/tasks/TagInput';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore } from '@/store/settingsStore';
import { type NewTaskInput, selectAllTags, useTasksStore } from '@/store/tasksStore';
import { useUndoStore } from '@/store/undoStore';
import type {
  CustomCategory,
  ISODateString,
  Task,
  TaskCategory,
  TaskPriority,
  TaskStep,
} from '@/types';
import {
  addDays,
  anchorDayFor,
  DAY_PARTS,
  firstRuleDate,
  isDayPart,
  isRecurring,
  occurrenceOnDay,
  presetFor,
  resolveOccurrence,
  taskSchema,
  todayISO,
  zodResolver,
} from '@/utils';

import { type RecurrenceScope, RecurrenceScopeSheet } from './RecurrenceScopeSheet';
import { RepeatBuilder } from './RepeatBuilder';
import { draftFromTask, presetDraft, type RepeatDraft, ruleFromDraft } from './repeatDraft';
import { cleanSteps, StepsEditor } from './StepsEditor';
import { type TaskEditPatches, taskEditPatches } from './taskEdit';
import { deleteTasksWithUndo, taskCount } from './taskUndo';

interface TaskComposerProps {
  visible: boolean;
  onClose: () => void;
  /** When provided, the composer edits this task instead of creating one. */
  task?: Task | null;
  /** For a repeating task, the occurrence the edit was opened from — an
   *  Upcoming row's day. Defaults to the occurrence its row stands for today. */
  occurrenceDate?: ISODateString;
  /** Default a brand-new task's due date to today (e.g. quick-add from home). */
  defaultDueToday?: boolean;
  /** A new task's starting point — what a capture line had read, when its
   *  "More details" opens the form. Its date, or lack of one, is kept. */
  initial?: NewTaskInput;
}

interface FormValues {
  title: string;
  description: string;
}

/** Bottom-sheet composer for creating or editing a task. */
export function TaskComposer({
  visible,
  onClose,
  task: given,
  occurrenceDate,
  defaultDueToday,
  initial,
}: TaskComposerProps) {
  const theme = useTheme();
  const add = useTasksStore((s) => s.add);
  const update = useTasksStore((s) => s.update);
  const updateOccurrence = useTasksStore((s) => s.updateOccurrence);
  // The series as stored. A row may hand over its occurrence's version, with
  // that day's override applied; edits are measured against the right one.
  const stored = useTasksStore((s) => (given ? s.tasks.find((t) => t.id === given.id) : undefined));
  const task = stored ?? given;
  const repeating = !!task && isRecurring(task.recurrence);
  // The occurrence an edit to "only this one" is written against.
  const occurrence = task
    ? (occurrenceDate ?? occurrenceOnDay(task, todayISO()) ?? todayISO())
    : todayISO();
  // What the form opened with, to tell what an edit changed.
  const openedWith = useRef<NewTaskInput | null>(null);
  // Held while the recurring-scope sheet is open.
  const [pending, setPending] = useState<TaskEditPatches | null>(null);
  const allTasks = useTasksStore((s) => s.tasks);
  const customCats = useSettingsStore((s) => s.customTaskCategories);
  const addCustomCat = useSettingsStore((s) => s.addTaskCategory);
  const removeCustomCat = useSettingsStore((s) => s.removeTaskCategory);
  const editing = !!task;

  const [category, setCategory] = useState<TaskCategory | string>('personal');
  const [showAddCat, setShowAddCat] = useState(false);
  const [priority, setPriority] = useState<TaskPriority>('none');
  // The repeat as it's being chosen (0067); a rule is written only once it's
  // touched, or when the task already had one.
  const [repeat, setRepeat] = useState<RepeatDraft>(() => presetDraft('none', todayISO()));
  const repeatTouched = useRef(false);
  const [due, setDue] = useState<string | undefined>(undefined);
  // Parked (0065): no date at all, apart from "No date" — not now, not lost.
  const [someday, setSomeday] = useState(false);
  const [dueTime, setDueTime] = useState<string | undefined>(undefined);
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(false);
  const [tags, setTags] = useState<string[]>([]);
  const [steps, setSteps] = useState<TaskStep[]>([]);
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
  // A repeating task opens on its occurrence: that day's title, time, length
  // and so on, with the series' date, repeat, tags and reminder.
  useEffect(() => {
    if (!visible) return;
    const seed = task && repeating ? resolveOccurrence(task, occurrence) : (task ?? initial);
    const series = task ?? initial;
    const opened: NewTaskInput = {
      title: seed?.title ?? '',
      description: seed?.description?.trim() || undefined,
      category: seed?.category ?? 'personal',
      priority: seed?.priority ?? 'none',
      recurrence: series?.recurrence ?? 'none',
      recurrenceDays:
        series?.recurrence === 'custom' ? (series.recurrenceDays ?? [1, 3, 5]) : undefined,
      recurrenceAnchorDay: anchorDayFor(series?.recurrence ?? 'none', series?.dueDate),
      ...(series?.recurrenceRule && { recurrenceRule: series.recurrenceRule }),
      dueDate: task ? task.dueDate : initial ? initial.dueDate : todayISO(),
      dueTime: seed?.dueTime || undefined,
      reminderEnabled: !!series?.reminderEnabled && !!seed?.dueTime && !isDayPart(seed.dueTime),
      tags: series?.tags ?? [],
      estimateMinutes: seed?.estimateMinutes,
      // The series' steps: a repeat's are the same every time, ticked per day.
      steps: series?.steps,
      ...(series?.someday && { someday: true }),
    };
    openedWith.current = opened;
    setCategory(opened.category);
    setPriority(opened.priority);
    setRepeat(draftFromTask(series, opened.dueDate ?? todayISO()));
    repeatTouched.current = false;
    setDue(opened.dueDate);
    setSomeday(!!opened.someday);
    setDueTime(opened.dueTime);
    setReminderEnabled(!!opened.reminderEnabled);
    setTags(opened.tags ?? []);
    setSteps(opened.steps ?? []);
    setEstimate(opened.estimateMinutes);
    reset({ title: opened.title, description: seed?.description ?? '' });
    // Seeded once per open: a sync landing mid-edit must not reset the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, given?.id, occurrenceDate, defaultDueToday, initial, reset]);

  function close() {
    onClose();
  }

  // Gone at once, back from the toast — no "This can't be undone" to answer.
  function deleteNow() {
    if (!task) return;
    close();
    deleteTasksWithUndo([task.id]);
  }

  // A custom category goes at once, and Undo brings it back. Tasks filed under
  // it keep it, and read "Custom" until it returns or they're given another.
  function removeCategory(cat: CustomCategory) {
    if (category === cat.id) setCategory('personal');
    removeCustomCat(cat.id);
    const using = allTasks.filter((t) => t.category === cat.id).length;
    useUndoStore
      .getState()
      .push(
        using > 0
          ? `Removed “${cat.label}” · ${taskCount(using)} keep it as Custom`
          : `Removed “${cat.label}”`,
        () => addCustomCat(cat),
      );
  }

  /** The repeat's fields for the save. Untouched, a repeat stays exactly as it
   *  opened — a preset keeps its own path, so editing a title never writes a
   *  rule. Touched, or on a task with a rule, it's a rule (0067), with the
   *  nearest preset beside it and the due date on its first day. */
  function repeatFields(): Pick<
    NewTaskInput,
    'recurrence' | 'recurrenceDays' | 'recurrenceAnchorDay' | 'recurrenceRule' | 'dueDate'
  > {
    const opened = openedWith.current;
    const hadRule = !!opened?.recurrenceRule;
    if (!repeatTouched.current && (!hadRule || due === opened?.dueDate)) {
      const recurrence = opened?.recurrence ?? 'none';
      return {
        recurrence,
        recurrenceDays: opened?.recurrenceDays,
        // The intended day-of-month, so monthly/quarterly/yearly rolls clamp to
        // it instead of drifting (the 31st staying the 31st).
        recurrenceAnchorDay: anchorDayFor(recurrence, due),
        ...(hadRule && { recurrenceRule: opened!.recurrenceRule }),
        dueDate: due,
      };
    }
    const drafted = ruleFromDraft(repeat, due ?? todayISO());
    // Anchored on its first day, so "every 2 months" counts from that one.
    const rule = drafted && { ...drafted, start: firstRuleDate(drafted) ?? drafted.start };
    if (!rule) {
      return {
        recurrence: 'none',
        recurrenceDays: undefined,
        recurrenceAnchorDay: undefined,
        ...(hadRule && { recurrenceRule: undefined }),
        dueDate: due,
      };
    }
    const preset = presetFor(rule);
    return {
      recurrence: preset.recurrence,
      recurrenceDays: preset.recurrenceDays,
      recurrenceAnchorDay: preset.recurrenceAnchorDay,
      recurrenceRule: rule,
      dueDate: rule.start,
    };
  }

  function onSubmit(values: FormValues) {
    const repeatPart = repeatFields();
    const payload: NewTaskInput = {
      title: values.title.trim(),
      description: values.description.trim() || undefined,
      category,
      priority,
      ...repeatPart,
      dueTime: dueTime || undefined,
      // A day part has no moment to fire at; a switch left on from an exact
      // time used to stay on, and the row said "Reminder" for one never coming.
      reminderEnabled: reminderEnabled && hasConcreteTime,
      tags,
      estimateMinutes: estimate,
      steps: cleanSteps(steps),
      // Named only when parked, or when it was and no longer is.
      ...((someday || openedWith.current?.someday) && {
        someday: someday && !due && repeatPart.recurrence === 'none',
      }),
    };
    // Close the sheet immediately — the underlying stores apply optimistically
    // to local state and cache, so the UI reflects the change right away.
    // Any Supabase round-trip happens in the background.
    if (editing && task) {
      // Editing a repeating task is ambiguous — ask before writing, since
      // saving to the task itself rewrites every future occurrence. Nothing
      // changed, nothing to ask.
      if (repeating && openedWith.current) {
        const patches = taskEditPatches(openedWith.current, payload);
        if (Object.keys(patches.changed).length === 0) {
          close();
          return;
        }
        setPending(patches);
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
    if (!task || !pending) return;
    if (scope === 'series') {
      void update(task.id, pending.changed);
    } else {
      // The occurrence you opened, not the series' next due date: editing next
      // Thursday from Upcoming used to change tomorrow's. Its date, repeat,
      // tags and reminder can only change for the series, so they still do.
      if (Object.keys(pending.occurrence).length > 0) {
        void updateOccurrence(task.id, occurrence, pending.occurrence);
      }
      if (Object.keys(pending.seriesOnly).length > 0) void update(task.id, pending.seriesOnly);
    }
    setPending(null);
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
              onPress={deleteNow}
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
                  // Enter adds the task, as it does in the palette.
                  returnKeyType="done"
                  onSubmitEditing={handleSubmit(onSubmit)}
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

            <Field label="Steps · optional">
              <StepsEditor value={steps} onChange={setSteps} />
            </Field>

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
                      onPress={() => removeCategory(c)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove category ${c.label}`}
                      hitSlop={6}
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
                    selected={!someday && due === o.value}
                    onPress={() => {
                      setDue(o.value);
                      setSomeday(false);
                    }}
                  />
                ))}
                {/* A repeat is on its own days; only a one-off can be parked. */}
                {repeat.kind === 'none' && (
                  <Chip
                    label="Someday"
                    icon="file-tray-outline"
                    selected={someday}
                    onPress={() => {
                      setDue(undefined);
                      setSomeday(true);
                    }}
                  />
                )}
              </View>
              <View style={styles.datePickerWrap}>
                <DatePicker
                  value={due}
                  onChange={(d) => {
                    setDue(d);
                    if (d) setSomeday(false);
                  }}
                  label="Pick a specific date"
                />
              </View>
            </Field>

            <Field label="Repeat">
              <RepeatBuilder
                draft={repeat}
                due={due ?? todayISO()}
                onChange={(next) => {
                  repeatTouched.current = true;
                  setRepeat(next);
                  // A repeat is on its own days, never parked.
                  if (next.kind !== 'none') setSomeday(false);
                }}
              />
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
        date={pending && task ? occurrence : null}
        title={task ? `Edit “${task.title}”` : undefined}
        seriesChangesToo={!!pending && Object.keys(pending.seriesOnly).length > 0}
        onClose={() => setPending(null)}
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
