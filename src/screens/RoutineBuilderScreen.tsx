import Ionicons from '@expo/vector-icons/Ionicons';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddCategorySheet } from '@/components/AddCategorySheet';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { DurationPicker } from '@/components/DurationPicker';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { safeEdges } from '@/components/safeEdges';
import { Text } from '@/components/Text';
import { TimePicker } from '@/components/TimePicker';
import { activeRoutineType, ROUTINE_TYPES } from '@/constants/routines';
import { ROUTINE_TEMPLATES, type RoutineTemplate } from '@/constants/routineTemplates';
import { radius, spacing } from '@/constants/theme';
import { type DraftStepRow, DraggableStepEditor, TimeBlockSheet } from '@/features';
import {
  draftFromRoutine,
  draftFromTemplate,
  type TimeMode,
} from '@/features/routines/routineDraft';
import { StepDetailsSheet } from '@/features/routines/StepDetailsSheet';
import { StepHabitSheet } from '@/features/routines/StepHabitSheet';
import { nudgeStepMinutes } from '@/features/routines/stepMinutes';
import { useBottomPadding } from '@/hooks/useBottomPadding';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { selectActiveHabits, useHabitsStore } from '@/store/habitsStore';
import {
  selectActiveRoutines,
  selectRoutineById,
  stepExtras,
  useRoutinesStore,
} from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import type { Routine, RoutineReminder, RoutineType } from '@/types';
import {
  createId,
  describePlan,
  describeReminder,
  REMINDER_FOLLOW_UP_OPTIONS,
  REMINDER_LEAD_OPTIONS,
  routinePlan,
  sameReminder,
} from '@/utils';
import { confirmDialog } from '@/utils/confirm';

type BuilderRoute = RouteProp<AppStackParamList, 'RoutineBuilder'>;

const DAY_OPTIONS = [
  { label: 'Mon', name: 'Monday', value: 1 },
  { label: 'Tue', name: 'Tuesday', value: 2 },
  { label: 'Wed', name: 'Wednesday', value: 3 },
  { label: 'Thu', name: 'Thursday', value: 4 },
  { label: 'Fri', name: 'Friday', value: 5 },
  { label: 'Sat', name: 'Saturday', value: 6 },
  { label: 'Sun', name: 'Sunday', value: 0 },
];

const newRow = (): DraftStepRow => ({ key: createId('step'), title: '' });

const TIME_MODES: { id: TimeMode; label: string }[] = [
  { id: 'auto', label: 'From its steps' },
  { id: 'start', label: 'Start at' },
  { id: 'doneBy', label: 'Done by' },
];

/** What the builder would save, as one comparable string — so leaving can tell
 *  an edited routine from an untouched one. Blank rows don't count. */
function draftKey(draft: {
  name: string;
  type: RoutineType;
  days: number[];
  steps: DraftStepRow[];
  duration?: number;
  backupRoutineId?: string;
  startTime?: string;
  doneBy?: string;
  onDemand?: boolean;
  reminder?: RoutineReminder;
}): string {
  return JSON.stringify([
    describeReminder(draft.reminder),
    !!draft.onDemand,
    draft.startTime,
    draft.doneBy,
    draft.name.trim(),
    draft.type,
    [...draft.days].sort(),
    draft.steps
      .filter((s) => s.title.trim())
      .map((s) => [
        s.key,
        s.title.trim(),
        s.timeBlock,
        s.durationMinutes,
        !!s.essential,
        s.habit?.id,
        s.habit?.amount,
        s.note,
        s.url,
        !!s.optional,
        s.days,
        s.emoji,
      ]),
    draft.duration,
    draft.backupRoutineId,
  ]);
}

export function RoutineBuilderScreen() {
  const theme = useTheme();
  const footerPadding = useBottomPadding(spacing.sm);
  const navigation = useNavigation();
  const { isWide } = useResponsive();
  const route = useRoute<BuilderRoute>();
  const routineId = route.params?.routineId;

  const routine = useRoutinesStore(selectRoutineById(routineId ?? ''));
  // Duplicate: a new routine, filled in from this one. Nothing is made until
  // Save, so backing out of a copy you didn't want leaves nothing behind.
  const source = useRoutinesStore(selectRoutineById(route.params?.duplicateOf ?? ''));
  const allRoutines = useRoutinesStore(selectActiveRoutines);
  const add = useRoutinesStore((s) => s.add);
  const update = useRoutinesStore((s) => s.update);
  const saveSteps = useRoutinesStore((s) => s.saveSteps);
  const customTypes = useSettingsStore((s) => s.customRoutineTypes);
  const addCustomType = useSettingsStore((s) => s.addRoutineType);
  const removeCustomType = useSettingsStore((s) => s.removeRoutineType);
  const habits = useHabitsStore(selectActiveHabits);
  const allHabits = useHabitsStore((s) => s.habits);
  const habitsById = useMemo(
    () => Object.fromEntries(allHabits.map((h) => [h.id, h])),
    [allHabits],
  );
  const [showAddType, setShowAddType] = useState(false);
  const editing = !!routineId && !!routine;

  const [initial] = useState(() =>
    routine ? draftFromRoutine(routine) : source ? draftFromRoutine(source, { copy: true }) : null,
  );
  const copying = !editing && !!initial;

  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState<RoutineType>(initial?.type ?? activeRoutineType());
  const [days, setDays] = useState<number[]>(initial?.days ?? []);
  const [onDemand, setOnDemand] = useState(!!initial?.onDemand);
  // Its own reminder (0063); undefined is the default — on, at the start.
  const [reminder, setReminder] = useState<RoutineReminder | undefined>(initial?.reminder);
  const remindersOn = useSettingsStore((s) => s.reminders.routines);
  const oneMessage = useSettingsStore((s) => s.reminders.daily);
  const [steps, setSteps] = useState<DraftStepRow[]>(() =>
    initial?.steps.length ? initial.steps : [newRow(), newRow()],
  );
  const [duration, setDuration] = useState<number | undefined>(initial?.duration);
  // The routine's own time: none (its steps' earliest, else the type's), a
  // start, or a done-by — one at most.
  const [timeMode, setTimeMode] = useState<TimeMode>(initial?.timeMode ?? 'auto');
  const [timeValue, setTimeValue] = useState<string | undefined>(initial?.timeValue);
  const startTime = timeMode === 'start' ? timeValue : undefined;
  const doneBy = timeMode === 'doneBy' ? timeValue : undefined;
  const [backupRoutineId, setBackupRoutineId] = useState<string | undefined>(
    initial?.backupRoutineId,
  );
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [timeForKey, setTimeForKey] = useState<string | null>(null);
  const [habitForKey, setHabitForKey] = useState<string | null>(null);
  const [detailsForKey, setDetailsForKey] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Leaving with unsaved edits asks first. Every way out — ✕, a swipe, the
  // back gesture — goes through `beforeRemove`; a save marks itself so it
  // leaves without asking.
  const draft = draftKey({
    name,
    type,
    days,
    steps,
    duration,
    backupRoutineId,
    startTime,
    doneBy,
    onDemand,
    reminder,
  });
  const [initialDraft] = useState(draft);
  const dirty = draft !== initialDraft;
  const saved = useRef(false);
  useEffect(
    () =>
      navigation.addListener('beforeRemove', (e) => {
        if (!dirty || saved.current) return;
        e.preventDefault();
        void confirmDialog({
          title: editing ? 'Discard your changes?' : 'Discard this routine?',
          message: 'What you changed here won’t be saved.',
          confirmLabel: 'Discard',
          cancelLabel: 'Keep editing',
          destructive: true,
        }).then((discard) => {
          if (discard) navigation.dispatch(e.data.action);
        });
      }),
    [navigation, dirty, editing],
  );

  /** A starter fills in the name, type, days and steps, to change from there. */
  function applyTemplate(t: RoutineTemplate) {
    const d = draftFromTemplate(t);
    setName(d.name);
    setType(d.type);
    setDays(d.days);
    setOnDemand(false);
    setSteps(d.steps);
    setTemplateId(t.id);
    setError(null);
  }

  function editTitle(key: string, title: string) {
    setSteps((prev) => prev.map((s) => (s.key === key ? { ...s, title } : s)));
    setError(null);
  }
  function deleteRow(key: string) {
    setSteps((prev) => prev.filter((s) => s.key !== key));
  }
  function pickTime(time?: string) {
    if (!timeForKey) return;
    setSteps((prev) => prev.map((s) => (s.key === timeForKey ? { ...s, timeBlock: time } : s)));
  }
  function adjustDuration(key: string, direction: 1 | -1) {
    setSteps((prev) =>
      prev.map((s) =>
        s.key === key
          ? { ...s, durationMinutes: nudgeStepMinutes(s.durationMinutes, direction) }
          : s,
      ),
    );
  }
  /** Enter in a step's title: on to the next step — the empty one below if
   *  there is one, else a new one. A blank title stays where it is. */
  function submitTitle(key: string) {
    const index = steps.findIndex((s) => s.key === key);
    if (index < 0 || !steps[index]!.title.trim()) return;
    const below = steps[index + 1];
    if (below && !below.title.trim()) {
      setFocusKey(below.key);
      return;
    }
    const row = newRow();
    setSteps((prev) => [...prev.slice(0, index + 1), row, ...prev.slice(index + 1)]);
    setFocusKey(row.key);
  }
  function moveStep(key: string, direction: 1 | -1) {
    setSteps((prev) => {
      const from = prev.findIndex((s) => s.key === key);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= prev.length) return prev;
      const next = prev.slice();
      [next[from], next[to]] = [next[to]!, next[from]!];
      return next;
    });
  }
  function toggleEssential(key: string) {
    setSteps((prev) => prev.map((s) => (s.key === key ? { ...s, essential: !s.essential } : s)));
  }

  // Estimated length: the user-set whole-routine duration, else the sum of steps.
  const stepMinutes = steps.reduce((sum, s) => sum + (s.durationMinutes ?? 0), 0);
  const backupOptions = allRoutines.filter((r) => r.id !== routineId);

  async function save() {
    const cleaned = steps.filter((s) => s.title.trim());
    if (!name.trim()) {
      setError('Name your routine');
      return;
    }
    if (cleaned.length === 0) {
      setError('Add at least one step');
      return;
    }
    saved.current = true;
    if (editing && routine) {
      await update(routine.id, {
        name: name.trim(),
        type,
        days,
        durationMinutes: duration,
        backupRoutineId,
        // Named only when changed: an edit that leaves the time alone never
        // touches the columns migration 0061 adds.
        ...(startTime !== routine.startTime && { startTime }),
        ...(doneBy !== routine.doneBy && { doneBy }),
        // The same for on demand (0062): only a routine that is, or was, names it.
        ...(onDemand !== !!routine.onDemand && { onDemand }),
        // And its reminder (0063): written only when changed.
        ...(!sameReminder(reminder, routine.reminder) && { reminder }),
      } as Partial<Routine>);
      // Each step keeps whatever the builder doesn't edit: rebuilding steps
      // field by field would quietly drop anything a newer version added.
      const before = new Map(routine.steps.map((s) => [s.id, s]));
      await saveSteps(
        routine.id,
        cleaned.map((s) => {
          // What the builder edits is set from the row, so a cleared note or
          // link is cleared rather than kept from before.
          const {
            habit: _habit,
            note: _note,
            url: _url,
            optional: _optional,
            days: _days,
            emoji: _emoji,
            ...kept
          } = before.get(s.key) ?? {};
          return {
            ...kept,
            id: s.key,
            title: s.title.trim(),
            timeBlock: s.timeBlock,
            durationMinutes: s.durationMinutes,
            essential: s.essential,
            ...(s.habit && { habit: s.habit }),
            ...stepExtras(s),
          };
        }),
      );
    } else {
      await add({
        name,
        type,
        days,
        durationMinutes: duration,
        backupRoutineId,
        startTime,
        doneBy,
        onDemand,
        reminder,
        steps: cleaned.map((s) => ({
          title: s.title,
          timeBlock: s.timeBlock,
          durationMinutes: s.durationMinutes,
          essential: s.essential,
          habit: s.habit,
          ...stepExtras(s),
        })),
      });
    }
    navigation.goBack();
  }

  const currentTime = steps.find((s) => s.key === timeForKey)?.timeBlock;
  // What the chosen time works out to today, from the steps and length as
  // drafted — the same plan the player and Today read, so a step on other days
  // or an optional one is left out of it here too.
  const plan = routinePlan({
    type,
    durationMinutes: duration,
    startTime,
    doneBy,
    steps: steps
      .filter((s) => s.title.trim())
      .map((s) => ({
        id: s.key,
        title: s.title,
        timeBlock: s.timeBlock,
        durationMinutes: s.durationMinutes,
        optional: s.optional,
        days: s.days,
      })),
  } as Routine);
  const planSummary =
    timeMode !== 'auto' && !timeValue
      ? null
      : (describePlan(plan) ??
        'No time of its own: give it one, or a step a time, to be reminded.');
  const habitStep = steps.find((s) => s.key === habitForKey) ?? null;

  return (
    <SafeAreaView
      style={[
        styles.safe,
        { backgroundColor: theme.colors.background },
        // Desktop: dim the surrounding page so the builder reads as a floating panel.
        isWide && {
          backgroundColor: 'rgba(20,18,15,0.4)',
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: spacing['2xl'],
        },
      ]}
      edges={isWide ? safeEdges() : safeEdges('top')}
    >
      <View
        style={[
          isWide && {
            width: '100%',
            maxWidth: 620,
            maxHeight: '88%',
            borderRadius: radius.xl,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface,
            overflow: 'hidden',
            ...(theme.shadow.lg as object),
          },
          isWide ? { flexShrink: 1 } : { flex: 1 },
        ]}
      >
        <View style={styles.header}>
          <IconButton icon="close" onPress={() => navigation.goBack()} accessibilityLabel="Close" />
          <Text variant="heading">
            {editing ? 'Edit routine' : copying ? 'Duplicate routine' : 'New routine'}
          </Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          scrollEnabled={!dragging}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Starters, for a new routine only: a tap fills in the form below. */}
          {!editing && !copying && (
            <View style={styles.field}>
              <Text variant="label" color="textMuted" style={styles.fieldLabel}>
                Start from
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.templates}
                keyboardShouldPersistTaps="handled"
              >
                {ROUTINE_TEMPLATES.map((t) => (
                  <Chip
                    key={t.id}
                    label={t.name}
                    icon={t.icon as keyof typeof Ionicons.glyphMap}
                    selected={templateId === t.id}
                    onPress={() => applyTemplate(t)}
                  />
                ))}
              </ScrollView>
              {templateId && (
                <Text variant="caption" color="textMuted" style={styles.templateWhy}>
                  {ROUTINE_TEMPLATES.find((t) => t.id === templateId)?.why} Change anything below.
                </Text>
              )}
            </View>
          )}

          <Input
            label="Name"
            placeholder="e.g. Morning reset"
            value={name}
            onChangeText={(t) => {
              setName(t);
              setError(null);
            }}
            containerStyle={styles.field}
          />

          <View style={styles.field}>
            <Text variant="label" color="textMuted" style={styles.fieldLabel}>
              Routine type
            </Text>
            <View style={styles.chips}>
              {ROUTINE_TYPES.map((t) => (
                <Chip
                  key={t.id}
                  label={t.label}
                  icon={t.icon as keyof typeof Ionicons.glyphMap}
                  tone={t.color}
                  selected={type === t.id}
                  onPress={() => setType(t.id)}
                />
              ))}
              {customTypes.map((c) => (
                <View key={c.id} style={styles.customChipWrap}>
                  <Chip
                    label={c.label}
                    icon={c.icon as keyof typeof Ionicons.glyphMap}
                    tone={c.color}
                    selected={type === c.id}
                    onPress={() => setType(c.id as RoutineType)}
                  />
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      if (type === c.id) setType(activeRoutineType());
                      removeCustomType(c.id);
                    }}
                    style={[styles.removeBtn, { backgroundColor: theme.colors.backgroundDim }]}
                    accessibilityLabel={`Remove ${c.label}`}
                  >
                    <Ionicons name="close" size={10} color={theme.colors.textMuted} />
                  </Pressable>
                </View>
              ))}
              <Chip label="Add" icon="add-outline" onPress={() => setShowAddType(true)} />
            </View>
          </View>

          <View style={styles.field}>
            <Text variant="label" color="textMuted" style={styles.fieldLabel}>
              Which days?{' '}
              <Text variant="caption" color="textMuted">
                {onDemand ? '(none of its own)' : days.length === 0 ? '(every day)' : ''}
              </Text>
            </Text>
            <View style={styles.dayChips}>
              {DAY_OPTIONS.map((d) => {
                const selected = !onDemand && days.includes(d.value);
                return (
                  <Pressable
                    key={d.value}
                    onPress={() => {
                      // A day of its own makes it a scheduled routine again.
                      if (onDemand) {
                        setOnDemand(false);
                        setDays([d.value]);
                        return;
                      }
                      setDays((prev) =>
                        prev.includes(d.value)
                          ? prev.filter((v) => v !== d.value)
                          : [...prev, d.value],
                      );
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={d.name}
                    accessibilityState={{ selected }}
                    aria-pressed={selected}
                    style={[
                      styles.dayChip,
                      { borderColor: selected ? theme.colors.primary : theme.colors.border },
                      selected && { backgroundColor: theme.colors.primary + '22' },
                    ]}
                  >
                    <Text
                      variant="caption"
                      style={{
                        color: selected ? theme.colors.primary : theme.colors.textMuted,
                        fontWeight: selected ? '700' : '400',
                      }}
                    >
                      {d.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {/* No day of its own: a Plan B, or a routine for when it's needed. */}
            <View style={[styles.chips, styles.onDemandRow]}>
              <Chip
                label="Only when I choose"
                icon="hand-left-outline"
                selected={onDemand}
                onPress={() => {
                  setOnDemand((v) => !v);
                  setDays([]);
                }}
              />
            </View>
          </View>

          <View style={styles.field}>
            <View style={styles.stepsHeader}>
              <Text variant="label" color="textMuted">
                Steps · drag to reorder
              </Text>
              <Text variant="caption" color="textMuted">
                {steps.filter((s) => s.title.trim()).length}
                {stepMinutes > 0 ? ` · ~${stepMinutes}m` : ''}
              </Text>
            </View>
            <Text variant="caption" color="textMuted" style={styles.stepsHint}>
              ★ marks an essential step (kept on a rough day). Use ± to set how long each step
              takes. Enter goes on to the next step.
            </Text>
            <DraggableStepEditor
              steps={steps}
              onReorder={setSteps}
              onEditTitle={editTitle}
              onSetTime={(key) => setTimeForKey(key)}
              onSetHabit={(key) => setHabitForKey(key)}
              onMore={(key) => setDetailsForKey(key)}
              habitsById={habitsById}
              onDelete={deleteRow}
              onAdjustDuration={adjustDuration}
              onToggleEssential={toggleEssential}
              onSubmitTitle={submitTitle}
              onMove={moveStep}
              showMoveButtons={isWide}
              focusKey={focusKey}
              onDraggingChange={setDragging}
            />
            <Pressable
              onPress={() => {
                const row = newRow();
                setSteps((prev) => [...prev, row]);
                setFocusKey(row.key);
              }}
              style={styles.addStep}
              accessibilityRole="button"
            >
              <Ionicons name="add" size={18} color={theme.colors.accentDeep} />
              <Text variant="bodyStrong" color="accentDeep">
                Add step
              </Text>
            </Pressable>
          </View>

          {/* Whole-routine duration */}
          <View style={styles.field}>
            <Text variant="label" color="textMuted" style={styles.fieldLabel}>
              How long does it take?{' '}
              <Text variant="caption" color="textMuted">
                {duration === undefined ? `(auto: ~${stepMinutes}m)` : ''}
              </Text>
            </Text>
            <DurationPicker
              value={duration}
              onChange={setDuration}
              noneLabel="Auto"
              presets={[15, 30, 45, 60, 90]}
            />
          </View>

          {/* The routine's own time — none for one with no day of its own. */}
          {!onDemand && (
            <View style={styles.field}>
              <Text variant="label" color="textMuted" style={styles.fieldLabel}>
                When?
              </Text>
              <View style={styles.chips}>
                {TIME_MODES.map((m) => (
                  <Chip
                    key={m.id}
                    label={m.label}
                    selected={timeMode === m.id}
                    onPress={() => setTimeMode(m.id)}
                  />
                ))}
              </View>
              {timeMode !== 'auto' && (
                <View style={styles.timeRow}>
                  <TimePicker
                    value={timeValue}
                    onChange={setTimeValue}
                    label={timeMode === 'doneBy' ? 'Done by…' : 'Starts at…'}
                    allowClear={false}
                  />
                </View>
              )}
              {planSummary && (
                <Text variant="caption" color="textMuted" style={styles.planSummary}>
                  {planSummary}
                </Text>
              )}
            </View>
          )}

          {/* Its reminder — none for a routine with no day of its own. */}
          {!onDemand && (
            <View style={styles.field}>
              <Text variant="label" color="textMuted" style={styles.fieldLabel}>
                Reminder
              </Text>
              <View style={styles.chips}>
                <Chip
                  label="Off"
                  selected={reminder?.enabled === false}
                  onPress={() =>
                    setReminder({ enabled: false, leadMinutes: reminder?.leadMinutes ?? 0 })
                  }
                />
                {REMINDER_LEAD_OPTIONS.map((lead) => (
                  <Chip
                    key={lead}
                    label={lead === 0 ? 'At the start' : `${lead} min before`}
                    selected={reminder?.enabled !== false && (reminder?.leadMinutes ?? 0) === lead}
                    onPress={() =>
                      setReminder({
                        enabled: true,
                        leadMinutes: lead,
                        ...(reminder?.followUpMinutes && {
                          followUpMinutes: reminder.followUpMinutes,
                        }),
                      })
                    }
                  />
                ))}
              </View>
              {reminder?.enabled !== false && (
                <>
                  <Text variant="caption" color="textMuted" style={styles.reminderSub}>
                    If it hasn’t started
                  </Text>
                  <View style={styles.chips}>
                    <Chip
                      label="No nudge"
                      selected={!reminder?.followUpMinutes}
                      onPress={() =>
                        setReminder({ enabled: true, leadMinutes: reminder?.leadMinutes ?? 0 })
                      }
                    />
                    {REMINDER_FOLLOW_UP_OPTIONS.map((after) => (
                      <Chip
                        key={after}
                        label={`${after} min after`}
                        selected={reminder?.followUpMinutes === after}
                        onPress={() =>
                          setReminder({
                            enabled: true,
                            leadMinutes: reminder?.leadMinutes ?? 0,
                            followUpMinutes: after,
                          })
                        }
                      />
                    ))}
                  </View>
                </>
              )}
              {/* Why a reminder this routine asks for may still not come. */}
              {reminder?.enabled !== false && (!remindersOn || oneMessage || !plan.start) && (
                <Text variant="caption" color="textMuted" style={styles.planSummary}>
                  {!remindersOn
                    ? 'Routine reminders are off for every routine in Settings → Reminders.'
                    : oneMessage
                      ? 'You get one message a day, and it names this routine. For a reminder at its start, turn that off in Settings → Reminders.'
                      : 'No time of its own to remind at: give it one under When?, or a step a time.'}
                </Text>
              )}
            </View>
          )}

          {/* Backup / Plan B routine */}
          {backupOptions.length > 0 && (
            <View style={styles.field}>
              <Text variant="label" color="textMuted" style={styles.fieldLabel}>
                Plan B · optional{' '}
                <Text variant="caption" color="textMuted">
                  a lighter routine to swap to on a rough day
                </Text>
              </Text>
              <View style={styles.chips}>
                <Chip
                  label="None"
                  selected={!backupRoutineId}
                  onPress={() => setBackupRoutineId(undefined)}
                />
                {backupOptions.map((r) => (
                  <Chip
                    key={r.id}
                    label={r.name}
                    selected={backupRoutineId === r.id}
                    onPress={() => setBackupRoutineId(r.id)}
                  />
                ))}
              </View>
            </View>
          )}

          {error && (
            <Text variant="caption" color="danger" style={styles.error}>
              {error}
            </Text>
          )}
        </ScrollView>

        <View
          style={[
            styles.footer,
            { borderTopColor: theme.colors.border, paddingBottom: footerPadding },
          ]}
        >
          <Button label={editing ? 'Save changes' : 'Create routine'} onPress={save} />
        </View>

        <StepHabitSheet
          step={habitStep}
          habits={habits}
          onPick={(link) =>
            setSteps((prev) => prev.map((s) => (s.key === habitForKey ? { ...s, habit: link } : s)))
          }
          onClose={() => setHabitForKey(null)}
        />
        <StepDetailsSheet
          // Keyed by step, so it opens on that step's details.
          key={detailsForKey ?? 'closed'}
          step={steps.find((s) => s.key === detailsForKey) ?? null}
          onSave={(details) =>
            setSteps((prev) =>
              prev.map((s) => (s.key === detailsForKey ? { ...s, ...details } : s)),
            )
          }
          onClose={() => setDetailsForKey(null)}
        />
        <TimeBlockSheet
          visible={timeForKey !== null}
          current={currentTime}
          onPick={pickTime}
          onClose={() => setTimeForKey(null)}
        />
        <AddCategorySheet
          visible={showAddType}
          onClose={() => setShowAddType(false)}
          onAdd={(cat) => {
            addCustomType(cat);
            setType(cat.id as RoutineType);
          }}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing['4xl'] },
  field: { marginBottom: spacing['2xl'] },
  fieldLabel: { marginBottom: spacing.sm, marginLeft: spacing['2xs'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  templates: { gap: spacing.sm, paddingRight: spacing.md },
  templateWhy: { marginTop: spacing.sm, marginLeft: spacing['2xs'] },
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
  stepsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
    marginLeft: spacing['2xs'],
  },
  addStep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['xs+'],
    marginTop: spacing.xs,
    marginLeft: spacing['2xs'],
  },
  stepsHint: { marginBottom: spacing.md, marginLeft: spacing['2xs'] },
  timeRow: { flexDirection: 'row', marginTop: spacing.sm },
  planSummary: { marginTop: spacing.sm, marginLeft: spacing['2xs'] },
  durationRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  durStepBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  durStepValue: { minWidth: 56, textAlign: 'center' },
  durResetBtn: { paddingHorizontal: spacing['sm+'], paddingVertical: spacing['xs+'] },
  error: { marginLeft: spacing['2xs'] },
  // Seven chips sharing the row, so they fit a 375px phone: at a fixed 42px
  // with 8px gaps they needed 342px of a 335px column.
  dayChips: { flexDirection: 'row', gap: spacing['xs+'] },
  onDemandRow: { marginTop: spacing.sm },
  reminderSub: { marginTop: spacing.md, marginBottom: spacing.sm, marginLeft: spacing['2xs'] },
  dayChip: {
    flex: 1,
    height: 36,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
