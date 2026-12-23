import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import {
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  type TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { AddCategorySheet } from '@/components/AddCategorySheet';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { DatePicker } from '@/components/DatePicker';
import { DurationPicker } from '@/components/DurationPicker';
import { Input } from '@/components/Input';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { TimePicker } from '@/components/TimePicker';
import { PRIORITY_BY_ID, ruleLabel, TASK_PRIORITIES } from '@/constants/tasks';
import { radius, spacing } from '@/constants/theme';
import { TagInput } from '@/features/tasks/TagInput';
import { useTaskLists } from '@/hooks/useTaskLists';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore } from '@/store/settingsStore';
import { type NewTaskInput, selectAllTags, useTasksStore } from '@/store/tasksStore';
import { logTap } from '@/store/usageLog';
import type {
  ISODateString,
  Task,
  TaskCategory,
  TaskPriority,
  TaskReminder,
  TaskStep,
} from '@/types';
import {
  addDays,
  anchorDayFor,
  DAY_PARTS,
  firstRuleDate,
  formatDuration,
  formatTimeLabel,
  isDayPart,
  isRecurring,
  occurrenceOnDay,
  presetFor,
  remindersOf,
  reminderWords,
  resolveOccurrence,
  sameReminders,
  standingReminders,
  storedReminders,
  taskSchema,
  todayISO,
  zodResolver,
} from '@/utils';
import { hasMouse } from '@/utils/pointer';

import { OptionRow } from './OptionRow';
import { type RecurrenceScope, RecurrenceScopeSheet } from './RecurrenceScopeSheet';
import { orderedReminders, ReminderPicker } from './ReminderPicker';
import { RepeatBuilder } from './RepeatBuilder';
import { draftFromTask, presetDraft, type RepeatDraft, ruleFromDraft } from './repeatDraft';
import { cleanSteps, StepsEditor } from './StepsEditor';
import { type TaskEditPatches, taskEditPatches } from './taskEdit';
import type { RememberedTask } from './taskMemory';
import { deleteTasksWithUndo } from './taskUndo';
import { TitleSuggestions, useTitleSuggestions } from './TitleSuggestions';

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

type Option = 'time' | 'repeat' | 'reminder' | 'notes' | 'steps' | 'priority' | 'length' | 'tags';

/**
 * Bottom-sheet composer for creating or editing a task: what, when and which
 * list, with everything else a line each under "More options". It opened on
 * details, steps, tags and an estimate, with the date and the list a scroll
 * below, and those two were the only ones most tasks were ever given.
 */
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
  const addCustomCat = useSettingsStore((s) => s.addTaskCategory);
  const editing = !!task;

  const [category, setCategory] = useState<TaskCategory | string>('personal');
  // Its section within the list (0069).
  const [section, setSection] = useState<string | undefined>(undefined);
  const lists = useTaskLists();
  const chosenList = lists.find((l) => l.id === category);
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
  // The standing reminders chosen (0068); a snooze on the task is kept as is.
  const [reminders, setReminders] = useState<TaskReminder[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [steps, setSteps] = useState<TaskStep[]>([]);
  const [estimate, setEstimate] = useState<number | undefined>(undefined);
  const tagSuggestions = useTasksStore(selectAllTags);
  // Everything past what, when and which list; and the one line of it open.
  const [moreOpen, setMoreOpen] = useState(false);
  const [option, setOption] = useState<Option | null>(null);
  const titleRef = useRef<TextInput>(null);
  const { height: windowHeight } = useWindowDimensions();
  // What was just opened is brought into view: it opens under the fold.
  const scroller = useRef<ScrollView>(null);
  const moreY = useRef(0);
  const linesY = useRef(0);
  const opening = useRef<Option | 'more' | null>(null);

  // Computed on each open (not at module load) so "Today"/"Tomorrow" stay
  // correct in a long-lived session that crosses midnight.
  const duePresets = useMemo(
    () => {
      const now = todayISO();
      const dayAfter = addDays(now, 2);
      return [
        { label: 'Today', value: now },
        { label: 'Tomorrow', value: addDays(now, 1) },
        // By its name: "Thursday" is how the day after tomorrow is said.
        {
          label: new Date(`${dayAfter}T00:00:00`).toLocaleDateString(undefined, {
            weekday: 'long',
          }),
          value: dayAfter,
        },
      ];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visible],
  );

  const { control, handleSubmit, reset, setValue, formState } = useForm<FormValues>({
    resolver: zodResolver(taskSchema.pick({ title: true, description: true })),
    defaultValues: { title: '', description: '' },
  });
  const typedTitle = useWatch({ control, name: 'title' });
  const notes = useWatch({ control, name: 'description' });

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
      ...(series?.section && { section: series.section }),
      priority: seed?.priority ?? 'none',
      recurrence: series?.recurrence ?? 'none',
      recurrenceDays:
        series?.recurrence === 'custom' ? (series.recurrenceDays ?? [1, 3, 5]) : undefined,
      recurrenceAnchorDay: anchorDayFor(series?.recurrence ?? 'none', series?.dueDate),
      ...(series?.recurrenceRule && { recurrenceRule: series.recurrenceRule }),
      dueDate: task ? task.dueDate : initial ? initial.dueDate : todayISO(),
      dueTime: seed?.dueTime || undefined,
      reminderEnabled: !!series?.reminderEnabled,
      ...(series?.reminders && { reminders: series.reminders }),
      tags: series?.tags ?? [],
      estimateMinutes: seed?.estimateMinutes,
      // The series' steps: a repeat's are the same every time, ticked per day.
      steps: series?.steps,
      ...(series?.someday && { someday: true }),
    };
    openedWith.current = opened;
    setCategory(opened.category);
    setSection(opened.section);
    setPriority(opened.priority);
    setRepeat(draftFromTask(series, opened.dueDate ?? todayISO()));
    repeatTouched.current = false;
    setDue(opened.dueDate);
    setSomeday(!!opened.someday);
    setDueTime(opened.dueTime);
    setReminders(orderedReminders(standingReminders(remindersOf(series ?? {}))));
    setTags(opened.tags ?? []);
    setSteps(opened.steps ?? []);
    setEstimate(opened.estimateMinutes);
    reset({ title: opened.title, description: seed?.description ?? '' });
    // Folded away unless it holds something: a time or a repeat already set
    // has to be in sight, and "More details" asked for the rest.
    setMoreOpen(
      (!task && !!initial) ||
        !!opened.dueTime ||
        opened.recurrence !== 'none' ||
        !!opened.reminderEnabled ||
        !!opened.description ||
        !!opened.steps?.length ||
        opened.priority !== 'none' ||
        opened.estimateMinutes !== undefined ||
        !!opened.tags?.length,
    );
    setOption(null);
    // Seeded once per open: a sync landing mid-edit must not reset the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, given?.id, occurrenceDate, defaultDueToday, initial, reset]);

  function close() {
    onClose();
  }

  // A task added before: its title and its list, and nothing it wasn't asked
  // for. A list since archived isn't chosen again.
  function takeRemembered(past: RememberedTask) {
    setValue('title', past.title, { shouldValidate: true });
    const list = lists.find((l) => l.id === past.category && !l.archived);
    if (list) {
      setCategory(list.id);
      setSection(past.section && list.sections.includes(past.section) ? past.section : undefined);
    }
    // Back in the title under a mouse, so Enter adds it. On a phone the
    // keyboard goes, and the day and the list are in view.
    if (hasMouse) titleRef.current?.focus();
  }
  const suggested = useTitleSuggestions({
    typed: typedTitle,
    chosen: category,
    enabled: visible && !editing,
    onPick: takeRemembered,
  });

  // Gone at once, back from the toast — no "This can't be undone" to answer.
  function deleteNow() {
    if (!task) return;
    close();
    deleteTasksWithUndo([task.id]);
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

  /** The reminders as stored (0068): `reminderEnabled` for "has one", and the
   *  list only when there's more to say than at the time — or it had one. */
  function reminderFields(): Pick<NewTaskInput, 'reminderEnabled' | 'reminders'> {
    const opened = openedWith.current;
    const snoozes = (opened?.reminders ?? []).filter((r) => r.kind === 'once');
    const full = [...reminders, ...snoozes];
    const stored = storedReminders(full);
    // Unchanged, whatever its order: as it was.
    const list =
      opened?.reminders && sameReminders(full, opened.reminders)
        ? opened.reminders
        : stored.reminders;
    return {
      reminderEnabled: stored.reminderEnabled,
      ...((list || opened?.reminders) && { reminders: list }),
    };
  }

  function onSubmit(values: FormValues) {
    const repeatPart = repeatFields();
    const payload: NewTaskInput = {
      title: values.title.trim(),
      description: values.description.trim() || undefined,
      category,
      // Named only when in one, or when it was (0069).
      ...((section || openedWith.current?.section) && { section }),
      priority,
      ...repeatPart,
      dueTime: dueTime || undefined,
      ...reminderFields(),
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
    logTap('task.capture.form');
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

  function chooseDay(date: string | undefined) {
    setDue(date);
    setSomeday(false);
  }
  const repeatRule = ruleFromDraft(repeat, due ?? todayISO());
  const optionRow = (name: Option) => ({
    open: option === name,
    onToggle: () => {
      opening.current = option === name ? null : name;
      setOption(option === name ? null : name);
    },
    onLayout: (e: LayoutChangeEvent) => {
      if (opening.current !== name) return;
      opening.current = null;
      scroller.current?.scrollTo({ y: moreY.current + linesY.current + e.nativeEvent.layout.y });
    },
  });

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
          ref={scroller}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ maxHeight: Math.max(520, Math.round(windowHeight * 0.62)) }}
        >
          <View style={styles.form}>
            <Controller
              control={control}
              name="title"
              render={({ field: { onChange, value, onBlur } }) => (
                <Input
                  ref={titleRef}
                  label="Task"
                  placeholder="What needs doing?"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  autoFocus={!editing}
                  error={formState.errors.title?.message}
                  // Enter adds the task, as it does in the palette.
                  returnKeyType="done"
                  onSubmitEditing={handleSubmit(onSubmit)}
                  onKeyPress={suggested.onKeyPress}
                  testID="task-composer-title"
                />
              )}
            />
            <TitleSuggestions
              items={suggested.items}
              active={suggested.active}
              onPick={takeRemembered}
            />

            <Field label="When">
              <View style={styles.chips}>
                {duePresets.map((o) => (
                  <Chip
                    key={o.label}
                    label={o.label}
                    selected={!someday && due === o.value}
                    onPress={() => chooseDay(o.value)}
                  />
                ))}
                <Chip
                  label="No date"
                  selected={!someday && !due}
                  onPress={() => chooseDay(undefined)}
                />
                {/* Parked from its ⋯ menu; here only to say so, and to undo. */}
                {someday && <Chip label="Someday" icon="file-tray-outline" selected />}
              </View>
              <View style={styles.datePickerWrap}>
                <DatePicker
                  // Its own date only: a chip above already says "Today".
                  value={duePresets.some((o) => o.value === due) ? undefined : due}
                  onChange={chooseDay}
                  label="Pick another date"
                />
              </View>
            </Field>

            {/* Its list (item 12): your lists in their order, and a section
                when the list has them. Lists are changed on their own page. */}
            <Field label="List">
              <View style={styles.chips}>
                {lists
                  .filter((l) => !l.archived || l.id === category)
                  .map((l) => (
                    <Chip
                      key={l.id}
                      label={l.label}
                      icon={l.icon as keyof typeof Ionicons.glyphMap}
                      tone={l.color}
                      selected={category === l.id}
                      onPress={() => {
                        setCategory(l.id);
                        if (section && !l.sections.includes(section)) setSection(undefined);
                      }}
                    />
                  ))}
                <Chip label="New list" icon="add-outline" onPress={() => setShowAddCat(true)} />
              </View>
              {chosenList && chosenList.sections.length > 0 && (
                <View style={[styles.chips, { marginTop: spacing.sm }]}>
                  <Chip
                    label="No section"
                    selected={!section}
                    onPress={() => setSection(undefined)}
                  />
                  {chosenList.sections.map((name) => (
                    <Chip
                      key={name}
                      label={name}
                      icon="albums-outline"
                      selected={section === name}
                      onPress={() => setSection(name)}
                    />
                  ))}
                </View>
              )}
            </Field>

            <View onLayout={(e) => (moreY.current = e.nativeEvent.layout.y)}>
              <Pressable
                onPress={() => {
                  opening.current = moreOpen ? null : 'more';
                  setMoreOpen(!moreOpen);
                }}
                accessibilityRole="button"
                accessibilityLabel="More options"
                accessibilityState={{ expanded: moreOpen }}
                aria-expanded={moreOpen}
                testID="task-composer-more"
                style={({ pressed }) => [
                  styles.more,
                  pressed && { opacity: theme.interaction.pressedOpacity },
                ]}
              >
                <View style={styles.moreText}>
                  <Text variant="bodyStrong" color="accentDeep">
                    More options
                  </Text>
                  {!moreOpen && (
                    <Text variant="caption" color="textMuted">
                      Time, repeat, reminder, notes and more
                    </Text>
                  )}
                </View>
                <Ionicons
                  name={moreOpen ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={theme.colors.accentDeep}
                />
              </Pressable>

              {moreOpen && (
                <View
                  onLayout={(e) => {
                    linesY.current = e.nativeEvent.layout.y;
                    if (opening.current !== 'more') return;
                    opening.current = null;
                    scroller.current?.scrollTo({ y: moreY.current });
                  }}
                >
                  <OptionRow
                    {...optionRow('time')}
                    icon="time-outline"
                    label="Time"
                    value={dueTime ? formatTimeLabel(dueTime) : 'Any time'}
                    set={!!dueTime}
                  >
                    <View style={styles.chips}>
                      <Chip
                        label="Any time"
                        selected={!dueTime}
                        onPress={() => setDueTime(undefined)}
                      />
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
                  </OptionRow>
                  <OptionRow
                    {...optionRow('repeat')}
                    icon="repeat-outline"
                    label="Repeat"
                    value={repeatRule ? ruleLabel(repeatRule) : 'Never'}
                    set={!!repeatRule}
                  >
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
                  </OptionRow>
                  <OptionRow
                    {...optionRow('reminder')}
                    icon="notifications-outline"
                    label="Reminder"
                    value={reminders.map((r) => reminderWords(r, dueTime)).join(', ') || 'None'}
                    set={reminders.length > 0}
                  >
                    <ReminderPicker
                      value={reminders}
                      onChange={setReminders}
                      dueTime={dueTime}
                      hasDay={!!due || repeat.kind !== 'none'}
                    />
                  </OptionRow>
                  <OptionRow
                    {...optionRow('notes')}
                    icon="document-text-outline"
                    label="Notes"
                    value={notes.trim() || 'None'}
                    set={!!notes.trim()}
                  >
                    <Controller
                      control={control}
                      name="description"
                      render={({ field: { onChange, value, onBlur } }) => (
                        <Input
                          accessibilityLabel="Notes"
                          placeholder="Anything to remember about it"
                          value={value}
                          onChangeText={onChange}
                          onBlur={onBlur}
                          multiline
                        />
                      )}
                    />
                  </OptionRow>
                  <OptionRow
                    {...optionRow('steps')}
                    icon="list-outline"
                    label="Steps"
                    value={
                      steps.length
                        ? `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}`
                        : 'None'
                    }
                    set={steps.length > 0}
                  >
                    <StepsEditor value={steps} onChange={setSteps} />
                  </OptionRow>
                  <OptionRow
                    {...optionRow('priority')}
                    icon="flag-outline"
                    label="Priority"
                    value={PRIORITY_BY_ID[priority].label}
                    set={priority !== 'none'}
                  >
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
                  </OptionRow>
                  <OptionRow
                    {...optionRow('length')}
                    icon="hourglass-outline"
                    label="How long it takes"
                    value={estimate ? formatDuration(estimate) : 'Not set'}
                    set={!!estimate}
                  >
                    <DurationPicker value={estimate} onChange={setEstimate} />
                  </OptionRow>
                  <OptionRow
                    {...optionRow('tags')}
                    icon="pricetags-outline"
                    label="Tags"
                    value={tags.map((x) => `#${x}`).join(' ') || 'None'}
                    set={tags.length > 0}
                  >
                    <TagInput value={tags} onChange={setTags} suggestions={tagSuggestions} />
                  </OptionRow>
                </View>
              )}
            </View>
          </View>
        </ScrollView>
      </SheetOrModal>
      <AddCategorySheet
        noun="list"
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
  more: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  moreText: { flex: 1 },
});
