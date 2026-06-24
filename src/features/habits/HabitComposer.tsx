import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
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
import { useHabitsStore } from '@/store/habitsStore';
import { useSettingsStore } from '@/store/settingsStore';
import { zodResolver, habitSchema } from '@/utils';
import { HABIT_COLORS, HABIT_ICONS } from '@/constants/prompts';
import { HABIT_CATEGORIES, REMINDER_TIMES, WEEKDAYS } from '@/constants/habits';
import type { Habit, HabitCadence, HabitCategory } from '@/types';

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
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderTime, setReminderTime] = useState<string>('08:00');
  const [reminderWeekday, setReminderWeekday] = useState<number>(1);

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
    setReminderEnabled(habit?.reminderEnabled ?? false);
    setReminderTime(habit?.reminderTime ?? '08:00');
    setReminderWeekday(habit?.reminderWeekday ?? 1);
    reset({ name: habit?.name ?? '', description: habit?.description ?? '' });
  }, [visible, habit, reset]);

  async function onSubmit(values: FormValues) {
    const payload = {
      name: values.name.trim(),
      description: values.description.trim() || undefined,
      icon,
      color,
      category,
      cadence,
      targetPerPeriod: target,
      reminderEnabled,
      reminderTime: reminderEnabled ? reminderTime : undefined,
      reminderWeekday: reminderEnabled && cadence === 'weekly' ? reminderWeekday : undefined,
    };
    if (editing && habit) {
      await update(habit.id, payload);
    } else {
      await add(payload);
    }
    onClose();
  }

  return (
    <>
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <SafeAreaView edges={['bottom']} style={styles.sheetWrap} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: theme.colors.surface }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text variant="heading">{editing ? 'Edit habit' : 'New habit'}</Text>
            <IconButton icon="close" tone="soft" size={18} onPress={onClose} />
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.form}>
              <Controller
                control={control}
                name="name"
                render={({ field: { onChange, value, onBlur } }) => (
                  <Input
                    placeholder="e.g. Drink water, Read 10 pages"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    error={formState.errors.name?.message}
                  />
                )}
              />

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
                        onPress={() => {
                          if (category === c.id) setCategory('health');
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

              <Field label="Icon">
                <View style={styles.iconGrid}>
                  {HABIT_ICONS.map((name) => {
                    const active = icon === name;
                    return (
                      <Pressable
                        key={name}
                        onPress={() => setIcon(name)}
                        style={[
                          styles.iconTile,
                          {
                            backgroundColor: active ? color + '22' : theme.colors.backgroundDim,
                            borderColor: active ? color : 'transparent',
                          },
                        ]}
                      >
                        <Ionicons
                          name={name as keyof typeof Ionicons.glyphMap}
                          size={20}
                          color={active ? color : theme.colors.textMuted}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              </Field>

              <Field label="Colour">
                <View style={styles.colorRow}>
                  {HABIT_COLORS.map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => setColor(c)}
                      style={[
                        styles.swatch,
                        { backgroundColor: c, borderColor: color === c ? theme.colors.text : 'transparent' },
                      ]}
                    />
                  ))}
                </View>
              </Field>

              <Field label="Frequency">
                <View style={styles.chips}>
                  <Chip label="Daily" selected={cadence === 'daily'} onPress={() => setCadence('daily')} />
                  <Chip label="Weekly" selected={cadence === 'weekly'} onPress={() => setCadence('weekly')} />
                </View>
              </Field>

              <Field label={`Target · ${target}× per ${cadence === 'daily' ? 'day' : 'week'}`}>
                <View style={styles.chips}>
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                    <Chip key={n} label={`${n}`} selected={target === n} onPress={() => setTarget(n)} />
                  ))}
                </View>
              </Field>

              {/* Reminder */}
              <View style={styles.reminderHeader}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">Reminder</Text>
                  <Text variant="caption" color="textMuted">
                    A gentle nudge at your chosen time
                  </Text>
                </View>
                <Switch
                  value={reminderEnabled}
                  onValueChange={setReminderEnabled}
                  trackColor={{ true: theme.colors.accent, false: theme.colors.border }}
                  thumbColor={theme.colors.surface}
                />
              </View>

              {reminderEnabled && (
                <>
                  <Field label="Time">
                    <View style={styles.chips}>
                      {REMINDER_TIMES.map((t) => (
                        <Chip
                          key={t.value}
                          label={t.label}
                          selected={reminderTime === t.value}
                          onPress={() => setReminderTime(t.value)}
                        />
                      ))}
                    </View>
                  </Field>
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

              <Button
                label={editing ? 'Save changes' : 'Create habit'}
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
        setCategory(cat.id as HabitCategory);
        setColor(cat.color);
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
  form: { gap: 18, paddingBottom: 12 },
  fieldLabel: { marginBottom: 8, marginLeft: 2 },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  iconTile: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  colorRow: { flexDirection: 'row', gap: 12 },
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  customChipWrap: { position: 'relative' as const },
  removeBtn: {
    position: 'absolute' as const,
    top: -4,
    right: -4,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  reminderHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  submit: { marginTop: 8 },
});
