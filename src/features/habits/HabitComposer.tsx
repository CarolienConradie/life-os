import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { AddCategorySheet } from '@/components/AddCategorySheet';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { DatePicker } from '@/components/DatePicker';
import { Input } from '@/components/Input';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { TimePicker } from '@/components/TimePicker';
import {
  HABIT_CATEGORIES,
  HABIT_CATEGORY_BY_ID,
  HABIT_UNITS,
  REMINDER_TIMES,
  WEEKDAYS,
} from '@/constants/habits';
import { HABIT_TEMPLATES, type HabitTemplate } from '@/constants/habitTemplates';
import { HABIT_COLORS, HABIT_ICONS } from '@/constants/prompts';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useHabitsStore } from '@/store/habitsStore';
import { useSettingsStore } from '@/store/settingsStore';
import type { Habit, HabitCadence, HabitCategory } from '@/types';
import {
  addDays,
  daysBetween,
  formatDate,
  habitSchema,
  habitStart,
  isDayPart,
  isSpanCadence,
  todayISO,
  zodResolver,
} from '@/utils';

import { HabitColorPicker, HabitIconPicker } from './HabitIconPicker';

interface HabitComposerProps {
  visible: boolean;
  onClose: () => void;
  /** When provided, edits this habit instead of creating one. */
  habit?: Habit | null;
}

interface FormValues {
  name: string;
  description: string;
}

export function HabitComposer({ visible, onClose, habit }: HabitComposerProps) {
  const theme = useTheme();
  const add = useHabitsStore((s) => s.add);
  const update = useHabitsStore((s) => s.update);
  const customCats = useSettingsStore((s) => s.customHabitCategories);
  const addCustomCat = useSettingsStore((s) => s.addHabitCategory);
  const removeCustomCat = useSettingsStore((s) => s.removeHabitCategory);
  const editing = !!habit;

  const [icon, setIcon] = useState<string>(HABIT_ICONS[0]!);
  const [color, setColor] = useState<string>(HABIT_COLORS[0]!);
  const [category, setCategory] = useState<HabitCategory | string>('health');
  const [showAddCat, setShowAddCat] = useState(false);
  const [cadence, setCadence] = useState<HabitCadence>('daily');
  const [target, setTarget] = useState(1);
  const [unit, setUnit] = useState<string | undefined>(undefined);
  // Counted in taps (the default), or measured: an amount with a unit, or
  // minutes. A measured habit's target is a number typed in, not a stepper
  // that took 29 presses to reach "30 min".
  const [measureKind, setMeasureKind] = useState<'times' | 'amount' | 'minutes'>('times');
  const [measureTarget, setMeasureTarget] = useState('');
  const [measureUnit, setMeasureUnit] = useState('ml');
  const [scheduleDays, setScheduleDays] = useState<number[]>([1, 3, 5]); // Mon/Wed/Fri
  const [intervalDays, setIntervalDays] = useState(2);
  // "3× in 10 days": the stretch a per-days habit's target is across.
  const [spanDays, setSpanDays] = useState(10);
  const [monthDay, setMonthDay] = useState(1);
  const [nthWeek, setNthWeek] = useState(1); // 1st, 2nd, 3rd, 4th, or -1 for last
  const [nthWeekday, setNthWeekday] = useState(1); // Monday
  const [reminderEnabled, setReminderEnabled] = useState(false);
  // When the habit happens. Independent of whether it notifies: a habit can
  // belong to the morning without wanting a push at 8am sharp.
  const [reminderTime, setReminderTime] = useState<string | undefined>(undefined);
  const [reminderWeekday, setReminderWeekday] = useState<number>(1);
  // Building a habit, or breaking one. Chosen once, when it is made: a habit's
  // history means opposite things in the two, so an edit doesn't switch it.
  const [kind, setKind] = useState<'build' | 'quit'>('build');
  const [allowance, setAllowance] = useState(0);
  // When it starts counting, and for a challenge how many days it runs
  // (migration 0059). Null: no end.
  const [startDate, setStartDate] = useState(todayISO());
  // The starter the form was last filled from, if any — only to say why its
  // schedule is what it is.
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [challengeDays, setChallengeDays] = useState<number | null>(null);

  const { control, handleSubmit, reset, formState } = useForm<FormValues>({
    resolver: zodResolver(habitSchema.pick({ name: true, description: true })),
    defaultValues: { name: '', description: '' },
  });

  useEffect(() => {
    if (!visible) return;
    setIcon(habit?.icon ?? HABIT_ICONS[0]!);
    setColor(habit?.color ?? HABIT_COLORS[0]!);
    setCategory(habit?.category ?? 'health');
    setCadence(habit?.cadence ?? 'daily');
    setTarget(habit?.targetPerPeriod ?? 1);
    setUnit(habit?.unit ?? undefined);
    setMeasureKind(habit?.measure?.kind ?? 'times');
    setMeasureTarget(habit?.measure ? String(habit.measure.target) : '');
    setMeasureUnit(habit?.measure?.kind === 'amount' ? habit.measure.unit : 'ml');
    setScheduleDays(habit?.scheduleDays ?? [1, 3, 5]);
    setIntervalDays(habit?.intervalDays ?? 2);
    setSpanDays(habit?.cadence === 'perDays' ? (habit.intervalDays ?? 10) : 10);
    setMonthDay(habit?.monthDay ?? 1);
    setNthWeek(habit?.nthWeek ?? 1);
    setNthWeekday(habit?.nthWeekday ?? 1);
    setReminderEnabled(habit?.reminderEnabled ?? false);
    setReminderTime(habit?.reminderTime);
    setReminderWeekday(habit?.reminderWeekday ?? 1);
    setKind(habit?.kind ?? 'build');
    setAllowance(habit?.allowance ?? 0);
    setTemplateId(null);
    const start = habit ? habitStart(habit) : todayISO();
    setStartDate(start);
    setChallengeDays(habit?.endDate ? daysBetween(start, habit.endDate) + 1 : null);
    reset({ name: habit?.name ?? '', description: habit?.description ?? '' });
  }, [visible, habit, reset]);

  // Measured only for a habit due on days: a weekly amount ("150 min a week")
  // needs a period of its own, which is not built yet.
  const quitting = kind === 'quit';
  const measuring = !quitting && measureKind !== 'times' && !isSpanCadence(cadence);
  const measureValue = Number(measureTarget.replace(',', '.'));
  const measureValid =
    !measuring ||
    (Number.isFinite(measureValue) &&
      measureValue > 0 &&
      (measureKind === 'minutes' || measureUnit.trim().length > 0));

  /** Fill the form from a starter; everything stays editable. */
  function applyTemplate(t: HabitTemplate) {
    reset({ name: t.name, description: '' });
    setIcon(t.icon);
    setCategory(t.category);
    setColor(HABIT_CATEGORY_BY_ID[t.category]?.color ?? HABIT_COLORS[0]!);
    setKind(t.kind ?? 'build');
    setAllowance(t.allowance ?? 0);
    setCadence(t.cadence);
    setTarget(t.targetPerPeriod);
    setUnit(undefined);
    setMeasureKind(t.measure?.kind ?? 'times');
    setMeasureTarget(t.measure ? String(t.measure.target) : '');
    setMeasureUnit(t.measure?.kind === 'amount' ? t.measure.unit : 'ml');
    if (t.scheduleDays) setScheduleDays(t.scheduleDays);
    setReminderTime(t.reminderTime);
    setTemplateId(t.id);
  }

  /** The start and end fields, as a patch: only what this habit does not
   *  already have, so an edit that leaves them alone writes neither. */
  function lifePatch(): { startDate?: string; endDate?: string } {
    const endDate = challengeDays ? addDays(startDate, challengeDays - 1) : undefined;
    if (!editing || !habit) {
      return {
        ...(startDate !== todayISO() && { startDate }),
        ...(endDate && { endDate }),
      };
    }
    return {
      ...(startDate !== habitStart(habit) && { startDate }),
      ...(endDate !== habit.endDate && { endDate }),
    };
  }

  async function onSubmit(values: FormValues) {
    if (!measureValid) return;
    if (quitting) {
      // Only what a habit being broken has: no schedule, target or reminder.
      const quit = {
        name: values.name.trim(),
        description: values.description.trim() || undefined,
        icon,
        color,
        category,
        allowance,
        ...lifePatch(),
      };
      onClose();
      if (editing && habit) void update(habit.id, quit);
      else void add({ ...quit, kind: 'quit', cadence: 'daily', targetPerPeriod: 1 });
      return;
    }
    const measure = measuring
      ? {
          kind: measureKind as 'amount' | 'minutes',
          target: measureValue,
          unit: measureKind === 'minutes' ? 'min' : measureUnit.trim(),
        }
      : undefined;
    const payload = {
      name: values.name.trim(),
      description: values.description.trim() || undefined,
      icon,
      color,
      category,
      ...lifePatch(),
      cadence,
      targetPerPeriod: measure ? 1 : target,
      unit: !measure && target > 1 ? unit : undefined,
      // Only a habit that is or was measured names the column, so editing an
      // ordinary habit never touches a field a database before 0051 lacks.
      ...((measure || habit?.measure) && { measure }),
      scheduleDays: cadence === 'specificDays' ? scheduleDays : undefined,
      intervalDays:
        cadence === 'interval' ? intervalDays : cadence === 'perDays' ? spanDays : undefined,
      // Stretches run from the day the habit takes this schedule, the way
      // weeks run from Monday; an edit that keeps it keeps its anchor.
      ...(cadence === 'perDays' && {
        intervalStartDate:
          habit?.cadence === 'perDays' && habit.intervalStartDate
            ? habit.intervalStartDate
            : startDate > todayISO()
              ? startDate
              : todayISO(),
      }),
      monthDay: cadence === 'monthly' ? monthDay : undefined,
      nthWeek: cadence === 'nthWeekday' ? nthWeek : undefined,
      nthWeekday: cadence === 'nthWeekday' ? nthWeekday : undefined,
      // The time is the habit's slot in the day and is kept whether or not it
      // notifies — clearing it with the switch left the habit unorderable.
      // A day part never notifies (the scheduler skips it), so a reminder needs
      // both the switch and a concrete clock time.
      reminderEnabled: reminderEnabled && !!reminderTime && !isDayPart(reminderTime),
      reminderTime,
      reminderWeekday: cadence === 'weekly' ? reminderWeekday : undefined,
    };
    // Close immediately; stores apply optimistically so the UI updates now.
    onClose();
    if (editing && habit) {
      void update(habit.id, payload);
    } else {
      void add(payload);
    }
  }

  return (
    <>
      <SheetOrModal
        visible={visible}
        onClose={onClose}
        title={editing ? 'Edit habit' : 'New habit'}
        footer={
          <Button
            label={editing ? 'Save changes' : 'Create habit'}
            onPress={handleSubmit(onSubmit)}
            disabled={!measureValid}
          />
        }
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ maxHeight: 560 }}
        >
          <View style={styles.form}>
            {/* Starters, for a new habit only: a tap fills the form below. */}
            {!editing && (
              <View>
                <Text variant="label" color="textMuted" style={{ marginBottom: spacing.sm }}>
                  Start from
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.templates}
                >
                  {HABIT_TEMPLATES.map((t) => (
                    <Chip
                      key={t.id}
                      label={t.name}
                      icon={t.icon as keyof typeof Ionicons.glyphMap}
                      tone={HABIT_CATEGORY_BY_ID[t.category]?.color}
                      selected={templateId === t.id}
                      onPress={() => applyTemplate(t)}
                    />
                  ))}
                </ScrollView>
                {templateId && (
                  <Text variant="caption" color="textMuted" style={{ marginTop: spacing.sm }}>
                    {HABIT_TEMPLATES.find((t) => t.id === templateId)?.why} Change anything below.
                  </Text>
                )}
              </View>
            )}

            <Controller
              control={control}
              name="name"
              render={({ field: { onChange, value, onBlur } }) => (
                <Input
                  label="Name"
                  placeholder={
                    quitting
                      ? 'e.g. No phone in bed, Less sugar'
                      : 'e.g. Drink water, Read 10 pages'
                  }
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={formState.errors.name?.message}
                />
              )}
            />

            {!editing && (
              <Field label="Kind">
                <View style={styles.chips}>
                  <Chip
                    label="Build a habit"
                    icon="trending-up-outline"
                    selected={!quitting}
                    onPress={() => setKind('build')}
                  />
                  <Chip
                    label="Quit a habit"
                    icon="remove-circle-outline"
                    selected={quitting}
                    onPress={() => setKind('quit')}
                  />
                </View>
                <Text variant="caption" color="textMuted" style={{ marginTop: spacing.sm }}>
                  {quitting
                    ? 'Something to do less of. You record the slips; the count is days since the last one.'
                    : 'Something to do. You tick it off on the days it’s due.'}
                </Text>
              </Field>
            )}

            <Field label="Category">
              <View style={styles.chips}>
                {HABIT_CATEGORIES.map((c) => (
                  <Chip
                    key={c.id}
                    label={c.label}
                    icon={c.icon as keyof typeof Ionicons.glyphMap}
                    tone={c.color}
                    selected={category === c.id}
                    onPress={() => {
                      setCategory(c.id);
                      setColor(c.color);
                    }}
                  />
                ))}
                {customCats.map((c) => (
                  <View key={c.id} style={styles.customChipWrap}>
                    <Chip
                      label={c.label}
                      icon={c.icon as keyof typeof Ionicons.glyphMap}
                      tone={c.color}
                      selected={category === c.id}
                      onPress={() => {
                        setCategory(c.id as HabitCategory);
                        setColor(c.color);
                      }}
                    />
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        if (category === c.id) setCategory('health');
                        removeCustomCat(c.id);
                      }}
                      style={[styles.removeBtn, { backgroundColor: theme.colors.backgroundDim }]}
                      accessibilityLabel={`Remove ${c.label}`}
                    >
                      <Ionicons name="close" size={10} color={theme.colors.textMuted} />
                    </Pressable>
                  </View>
                ))}
                <Chip label="Add" icon="add-outline" onPress={() => setShowAddCat(true)} />
              </View>
            </Field>

            <Field label="Icon">
              <HabitIconPicker icon={icon} color={color} onChange={setIcon} />
            </Field>

            <Field label="Colour">
              <HabitColorPicker color={color} onChange={setColor} />
            </Field>

            <Field label="Starts">
              <View style={styles.chips}>
                <Chip
                  label="Today"
                  selected={startDate === todayISO()}
                  onPress={() => setStartDate(todayISO())}
                />
                <Chip
                  label="Tomorrow"
                  selected={startDate === addDays(todayISO(), 1)}
                  onPress={() => setStartDate(addDays(todayISO(), 1))}
                />
                <Chip
                  label="Next Monday"
                  selected={startDate === nextMonday()}
                  onPress={() => setStartDate(nextMonday())}
                />
              </View>
              <View style={styles.customTimeRow}>
                <DatePicker
                  value={startDate}
                  onChange={(v) => v && setStartDate(v)}
                  label="Or another day"
                />
              </View>
              {startDate !== todayISO() && (
                <Text variant="caption" color="textMuted" style={{ marginTop: spacing.sm }}>
                  {startDate > todayISO()
                    ? `Nothing is due before ${formatDate(startDate)}.`
                    : `Days from ${formatDate(startDate)} count. Log the ones you kept from its calendar.`}
                </Text>
              )}
            </Field>

            <Field label="Length">
              <View style={styles.chips}>
                <Chip
                  label="No end"
                  selected={challengeDays === null}
                  onPress={() => setChallengeDays(null)}
                />
                {[...new Set([7, 14, 21, 30, 66, 100, ...(challengeDays ? [challengeDays] : [])])]
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <Chip
                      key={n}
                      label={`${n} days`}
                      selected={challengeDays === n}
                      onPress={() => setChallengeDays(n)}
                    />
                  ))}
              </View>
              {challengeDays !== null && (
                <Text variant="caption" color="textMuted" style={{ marginTop: spacing.sm }}>
                  {`A challenge: it ends ${formatDate(addDays(startDate, challengeDays - 1))}, then stops being due. You can carry on from there.`}
                </Text>
              )}
            </Field>

            {quitting && (
              <Field label={`Allowed · ${allowance === 0 ? 'none' : `${allowance} a day`}`}>
                <Text variant="caption" color="textMuted" style={{ marginBottom: spacing.sm }}>
                  For cutting down rather than stopping: slips up to this many a day don’t reset the
                  count.
                </Text>
                <View style={styles.stepperRow}>
                  <Pressable
                    onPress={() => setAllowance((a) => Math.max(0, a - 1))}
                    disabled={allowance <= 0}
                    accessibilityRole="button"
                    accessibilityLabel="Fewer allowed"
                    style={[
                      styles.stepBtn,
                      {
                        backgroundColor: theme.colors.backgroundDim,
                        opacity: allowance <= 0 ? 0.4 : 1,
                      },
                    ]}
                  >
                    <Ionicons name="remove" size={20} color={theme.colors.text} />
                  </Pressable>
                  <Text variant="heading" style={styles.stepValue}>
                    {allowance}
                  </Text>
                  <Pressable
                    onPress={() => setAllowance((a) => Math.min(20, a + 1))}
                    disabled={allowance >= 20}
                    accessibilityRole="button"
                    accessibilityLabel="More allowed"
                    style={[
                      styles.stepBtn,
                      {
                        backgroundColor: theme.colors.backgroundDim,
                        opacity: allowance >= 20 ? 0.4 : 1,
                      },
                    ]}
                  >
                    <Ionicons name="add" size={20} color={theme.colors.text} />
                  </Pressable>
                </View>
              </Field>
            )}

            {!quitting && (
              <>
                <Field label="Frequency">
                  <View style={styles.chips}>
                    <Chip
                      label="Daily"
                      selected={cadence === 'daily'}
                      onPress={() => setCadence('daily')}
                    />
                    <Chip
                      label="Specific days"
                      selected={cadence === 'specificDays'}
                      onPress={() => setCadence('specificDays')}
                    />
                    <Chip
                      label={`Every ${intervalDays}d`}
                      selected={cadence === 'interval'}
                      onPress={() => setCadence('interval')}
                    />
                    {/* "Per …" is a target across a span, any of its days; "Day of
                        month" is one fixed day. Both used to be "…ly". */}
                    <Chip
                      label="Per week"
                      selected={cadence === 'weekly'}
                      onPress={() => setCadence('weekly')}
                    />
                    <Chip
                      label="Per month"
                      selected={cadence === 'perMonth'}
                      onPress={() => setCadence('perMonth')}
                    />
                    <Chip
                      label={`In ${spanDays} days`}
                      selected={cadence === 'perDays'}
                      onPress={() => setCadence('perDays')}
                    />
                    <Chip
                      label="Day of month"
                      selected={cadence === 'monthly'}
                      onPress={() => setCadence('monthly')}
                    />
                    <Chip
                      label="Nth weekday"
                      selected={cadence === 'nthWeekday'}
                      onPress={() => setCadence('nthWeekday')}
                    />
                  </View>
                </Field>

                {cadence === 'specificDays' && (
                  <Field label="Which days?">
                    <View style={styles.chips}>
                      {WEEKDAYS.map((d) => (
                        <Chip
                          key={d.value}
                          label={d.label}
                          selected={scheduleDays.includes(d.value)}
                          onPress={() =>
                            setScheduleDays((prev) =>
                              prev.includes(d.value)
                                ? prev.filter((v) => v !== d.value)
                                : [...prev, d.value].sort(),
                            )
                          }
                        />
                      ))}
                    </View>
                  </Field>
                )}

                {cadence === 'interval' && (
                  <Field label="Repeat every">
                    <View style={styles.chips}>
                      {[2, 3, 4, 5, 7, 10, 14].map((n) => (
                        <Chip
                          key={n}
                          label={`${n} days`}
                          selected={intervalDays === n}
                          onPress={() => setIntervalDays(n)}
                        />
                      ))}
                    </View>
                  </Field>
                )}

                {cadence === 'perDays' && (
                  <Field label="Stretch length">
                    <Text variant="caption" color="textMuted" style={{ marginBottom: spacing.sm }}>
                      Counted in back-to-back stretches from the day you start, the way a week
                      counts from Monday. Any day in a stretch will do.
                    </Text>
                    <View style={styles.chips}>
                      {[5, 7, 10, 14, 21, 28].map((n) => (
                        <Chip
                          key={n}
                          label={`${n} days`}
                          selected={spanDays === n}
                          onPress={() => setSpanDays(n)}
                        />
                      ))}
                    </View>
                  </Field>
                )}

                {cadence === 'nthWeekday' && (
                  <>
                    <Field label="Which occurrence?">
                      <View style={styles.chips}>
                        {[
                          { v: 1, label: '1st' },
                          { v: 2, label: '2nd' },
                          { v: 3, label: '3rd' },
                          { v: 4, label: '4th' },
                          { v: -1, label: 'Last' },
                        ].map((o) => (
                          <Chip
                            key={o.v}
                            label={o.label}
                            selected={nthWeek === o.v}
                            onPress={() => setNthWeek(o.v)}
                          />
                        ))}
                      </View>
                    </Field>
                    <Field label="Which weekday?">
                      <View style={styles.chips}>
                        {WEEKDAYS.map((d) => (
                          <Chip
                            key={d.value}
                            label={d.label}
                            selected={nthWeekday === d.value}
                            onPress={() => setNthWeekday(d.value)}
                          />
                        ))}
                      </View>
                    </Field>
                  </>
                )}

                {cadence === 'monthly' && (
                  <Field label="Day of month">
                    <View style={styles.chips}>
                      {[1, 5, 10, 15, 20, 25].map((n) => (
                        <Chip
                          key={n}
                          label={`${n}${n === 1 ? 'st' : n === 5 ? 'th' : 'th'}`}
                          selected={monthDay === n}
                          onPress={() => setMonthDay(n)}
                        />
                      ))}
                    </View>
                  </Field>
                )}

                {!isSpanCadence(cadence) && (
                  <Field label="Measured in">
                    <View style={styles.chips}>
                      {(
                        [
                          ['times', 'Times'],
                          ['amount', 'Amount'],
                          ['minutes', 'Minutes'],
                        ] as const
                      ).map(([kind, label]) => (
                        <Chip
                          key={kind}
                          label={label}
                          selected={measureKind === kind}
                          onPress={() => setMeasureKind(kind)}
                        />
                      ))}
                    </View>
                  </Field>
                )}

                {measuring && (
                  <Field
                    label={`Target · ${measureTarget || '…'} ${
                      measureKind === 'minutes' ? 'min' : measureUnit
                    } ${cadence === 'daily' ? 'a day' : 'each due day'}`}
                  >
                    <View style={styles.measureRow}>
                      <View style={{ flex: 1 }}>
                        <Input
                          value={measureTarget}
                          onChangeText={setMeasureTarget}
                          placeholder={measureKind === 'minutes' ? '30' : '2000'}
                          keyboardType="decimal-pad"
                          accessibilityLabel="Target amount"
                        />
                      </View>
                      {measureKind === 'amount' && (
                        <View style={{ flex: 1 }}>
                          <Input
                            value={measureUnit}
                            onChangeText={setMeasureUnit}
                            placeholder="ml"
                            accessibilityLabel="Unit"
                          />
                        </View>
                      )}
                    </View>
                    {measureKind === 'amount' && (
                      <View style={[styles.chips, { marginTop: spacing.sm }]}>
                        {MEASURE_UNITS.map((u) => (
                          <Chip
                            key={u}
                            label={u}
                            selected={measureUnit === u}
                            onPress={() => setMeasureUnit(u)}
                          />
                        ))}
                      </View>
                    )}
                  </Field>
                )}

                {!measuring && (
                  <Field
                    // A target is counted per period: the span for a span habit, the
                    // day for a daily one, and each due day for the rest — a "day of
                    // month" 3 means three on its one day, never three across it.
                    label={`Target · ${target}${unit ? ` ${unit}` : '×'} ${
                      cadence === 'weekly'
                        ? 'per week'
                        : cadence === 'perMonth'
                          ? 'per month'
                          : cadence === 'perDays'
                            ? `in each ${spanDays} days`
                            : cadence === 'daily'
                              ? 'per day'
                              : 'each due day'
                    }`}
                  >
                    <View style={styles.stepperRow}>
                      <Pressable
                        onPress={() => setTarget((t) => Math.max(1, t - 1))}
                        disabled={target <= 1}
                        accessibilityRole="button"
                        accessibilityLabel="Decrease target"
                        style={[
                          styles.stepBtn,
                          {
                            backgroundColor: theme.colors.backgroundDim,
                            opacity: target <= 1 ? 0.4 : 1,
                          },
                        ]}
                      >
                        <Ionicons name="remove" size={20} color={theme.colors.text} />
                      </Pressable>
                      <Text variant="heading" style={styles.stepValue}>
                        {target}
                      </Text>
                      <Pressable
                        onPress={() => setTarget((t) => Math.min(99, t + 1))}
                        disabled={target >= 99}
                        accessibilityRole="button"
                        accessibilityLabel="Increase target"
                        style={[
                          styles.stepBtn,
                          {
                            backgroundColor: theme.colors.backgroundDim,
                            opacity: target >= 99 ? 0.4 : 1,
                          },
                        ]}
                      >
                        <Ionicons name="add" size={20} color={theme.colors.text} />
                      </Pressable>
                    </View>
                  </Field>
                )}

                {!measuring && target > 1 && (
                  <Field label="Unit · optional">
                    <View style={styles.chips}>
                      {HABIT_UNITS.map((u) => (
                        <Chip
                          key={u.label}
                          label={u.label}
                          selected={(unit ?? undefined) === u.value}
                          onPress={() => setUnit(u.value)}
                        />
                      ))}
                    </View>
                  </Field>
                )}

                {/* When it happens — always offered. This is the habit's slot in the
                day: it orders Today and the Habits tab, and it is deliberately
                separate from whether the habit notifies. */}
                <Field label="When">
                  <Text variant="caption" color="textMuted" style={{ marginBottom: spacing.sm }}>
                    Sets where it sits in your day. Leave it out for an anytime habit.
                  </Text>
                  <View style={styles.chips}>
                    <Chip
                      label="Anytime"
                      selected={!reminderTime}
                      onPress={() => setReminderTime(undefined)}
                    />
                    {REMINDER_TIMES.map((t) => (
                      <Chip
                        key={t.value}
                        label={t.label}
                        selected={reminderTime === t.value}
                        onPress={() => setReminderTime(t.value)}
                      />
                    ))}
                  </View>
                  {/* The presets are shortcuts, not the whole vocabulary — a habit
                  at 06:40 has to be expressible too. */}
                  <View style={styles.customTimeRow}>
                    <TimePicker
                      label="Pick a time"
                      allowClear={false}
                      value={reminderTime && !isDayPart(reminderTime) ? reminderTime : undefined}
                      onChange={(v) => v && setReminderTime(v)}
                    />
                  </View>
                </Field>

                {/* Reminders are a separate question, and only a concrete clock time
                can carry one — a day part has no moment to fire at. */}
                <View style={styles.reminderHeader}>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">Remind me</Text>
                    <Text variant="caption" color="textMuted">
                      {!reminderTime
                        ? 'Pick a time above to enable'
                        : isDayPart(reminderTime)
                          ? 'A loose time of day, shown on the agenda without a notification'
                          : // Said rather than silently stored: nothing fires in a
                            // browser yet, and a switch that does nothing is a lie.
                            Platform.OS === 'web'
                            ? 'Saved for the phone app. The web app can’t send reminders yet'
                            : cadence === 'perMonth' || cadence === 'perDays'
                              ? 'A nudge near the end, only while it’s short'
                              : 'A nudge on the days it’s due, until it’s done'}
                    </Text>
                  </View>
                  <Switch
                    value={reminderEnabled}
                    onValueChange={setReminderEnabled}
                    disabled={!reminderTime || isDayPart(reminderTime)}
                    trackColor={{ true: theme.colors.accent, false: theme.colors.border }}
                    thumbColor={theme.colors.surface}
                  />
                </View>

                {/* Which day the weekly cadence lands on — a property of the
                schedule, not of the reminder, so it is always offered. */}
                {cadence === 'weekly' && (
                  <Field label="Day">
                    <View style={styles.chips}>
                      {WEEKDAYS.map((d) => (
                        <Chip
                          key={d.value}
                          label={d.label}
                          selected={reminderWeekday === d.value}
                          onPress={() => setReminderWeekday(d.value)}
                        />
                      ))}
                    </View>
                  </Field>
                )}
              </>
            )}
          </View>
        </ScrollView>
      </SheetOrModal>
      <AddCategorySheet
        visible={showAddCat}
        onClose={() => setShowAddCat(false)}
        onAdd={(cat) => {
          addCustomCat(cat);
          setCategory(cat.id as HabitCategory);
          setColor(cat.color);
        }}
      />
    </>
  );
}

/** The Monday after today — "start the week fresh". */
function nextMonday(): string {
  const today = todayISO();
  const dow = new Date(`${today}T00:00:00`).getDay();
  return addDays(today, (8 - dow) % 7 || 7);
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

/** Units offered for an amount; anything else can be typed. */
const MEASURE_UNITS = ['ml', 'pages', 'km', 'steps', 'reps'];

const styles = StyleSheet.create({
  measureRow: { flexDirection: 'row', gap: spacing.sm },
  form: { gap: spacing.xl, paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
  fieldLabel: { marginBottom: spacing.sm, marginLeft: spacing['2xs'] },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['sm+'] },
  iconTile: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  colorRow: { flexDirection: 'row', gap: spacing.md },
  swatch: { width: 34, height: 34, borderRadius: radius.full, borderWidth: 2 },
  customTimeRow: { marginTop: spacing['sm+'], flexDirection: 'row' },
  templates: { gap: spacing.sm, paddingRight: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: { minWidth: 40, textAlign: 'center' },
  customChipWrap: { position: 'relative' as const },
  removeBtn: {
    position: 'absolute' as const,
    top: -4,
    right: -4,
    width: 16,
    height: 16,
    borderRadius: radius.full,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  reminderHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
