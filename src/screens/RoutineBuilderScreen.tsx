import { Ionicons } from '@expo/vector-icons';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddCategorySheet } from '@/components/AddCategorySheet';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { Text } from '@/components/Text';
import { activeRoutineType, ROUTINE_TYPES } from '@/constants/routines';
import { type DraftStepRow, DraggableStepEditor, TimeBlockSheet } from '@/features';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { selectActiveRoutines, selectRoutineById, useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import type { Routine, RoutineType } from '@/types';
import { createId } from '@/utils';

type BuilderRoute = RouteProp<AppStackParamList, 'RoutineBuilder'>;

const DAY_OPTIONS = [
  { label: 'Mon', value: 1 },
  { label: 'Tue', value: 2 },
  { label: 'Wed', value: 3 },
  { label: 'Thu', value: 4 },
  { label: 'Fri', value: 5 },
  { label: 'Sat', value: 6 },
  { label: 'Sun', value: 0 },
];

const newRow = (): DraftStepRow => ({ key: createId('step'), title: '' });

export function RoutineBuilderScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const { isWide } = useResponsive();
  const route = useRoute<BuilderRoute>();
  const routineId = route.params?.routineId;

  const routine = useRoutinesStore(selectRoutineById(routineId ?? ''));
  const allRoutines = useRoutinesStore(selectActiveRoutines);
  const add = useRoutinesStore((s) => s.add);
  const update = useRoutinesStore((s) => s.update);
  const saveSteps = useRoutinesStore((s) => s.saveSteps);
  const customTypes = useSettingsStore((s) => s.customRoutineTypes);
  const addCustomType = useSettingsStore((s) => s.addRoutineType);
  const removeCustomType = useSettingsStore((s) => s.removeRoutineType);
  const [showAddType, setShowAddType] = useState(false);
  const editing = !!routineId && !!routine;

  const [name, setName] = useState(routine?.name ?? '');
  const [type, setType] = useState<RoutineType>(routine?.type ?? activeRoutineType());
  const [days, setDays] = useState<number[]>(routine?.days ?? []);
  const [steps, setSteps] = useState<DraftStepRow[]>(() =>
    routine && routine.steps.length
      ? routine.steps.map((s) => ({
          key: s.id,
          title: s.title,
          timeBlock: s.timeBlock,
          durationMinutes: s.durationMinutes,
          essential: s.essential,
        }))
      : [newRow(), newRow()],
  );
  const [duration, setDuration] = useState<number | undefined>(routine?.durationMinutes);
  const [backupRoutineId, setBackupRoutineId] = useState<string | undefined>(
    routine?.backupRoutineId,
  );
  const [dragging, setDragging] = useState(false);
  const [timeForKey, setTimeForKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  function adjustDuration(key: string, delta: number) {
    setSteps((prev) =>
      prev.map((s) =>
        s.key === key
          ? { ...s, durationMinutes: Math.max(0, (s.durationMinutes ?? 0) + delta) || undefined }
          : s,
      ),
    );
  }
  function toggleEssential(key: string) {
    setSteps((prev) => prev.map((s) => (s.key === key ? { ...s, essential: !s.essential } : s)));
  }

  // Estimated length: the user-set whole-routine duration, else the sum of steps.
  const stepMinutes = steps.reduce((sum, s) => sum + (s.durationMinutes ?? 0), 0);
  const totalMinutes = duration ?? stepMinutes;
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
    if (editing && routine) {
      await update(routine.id, {
        name: name.trim(),
        type,
        days,
        durationMinutes: duration,
        backupRoutineId,
      } as Partial<Routine>);
      await saveSteps(
        routine.id,
        cleaned.map((s) => ({
          id: s.key,
          title: s.title.trim(),
          timeBlock: s.timeBlock,
          durationMinutes: s.durationMinutes,
          essential: s.essential,
        })),
      );
    } else {
      await add({
        name,
        type,
        days,
        durationMinutes: duration,
        backupRoutineId,
        steps: cleaned.map((s) => ({
          title: s.title,
          timeBlock: s.timeBlock,
          durationMinutes: s.durationMinutes,
          essential: s.essential,
        })),
      });
    }
    navigation.goBack();
  }

  const currentTime = steps.find((s) => s.key === timeForKey)?.timeBlock;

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
          paddingHorizontal: 24,
        },
      ]}
      edges={isWide ? [] : ['top']}
    >
      <View
        style={[
          isWide && {
            width: '100%',
            maxWidth: 620,
            maxHeight: '88%',
            borderRadius: 22,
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
          <IconButton icon="close" onPress={() => navigation.goBack()} />
          <Text variant="heading">{editing ? 'Edit routine' : 'New routine'}</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          scrollEnabled={!dragging}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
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
              <Text variant="caption" color="textFaint">
                {days.length === 0 ? '(every day)' : ''}
              </Text>
            </Text>
            <View style={styles.dayChips}>
              {DAY_OPTIONS.map((d) => {
                const selected = days.includes(d.value);
                return (
                  <Pressable
                    key={d.value}
                    onPress={() =>
                      setDays((prev) =>
                        prev.includes(d.value)
                          ? prev.filter((v) => v !== d.value)
                          : [...prev, d.value],
                      )
                    }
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
          </View>

          <View style={styles.field}>
            <View style={styles.stepsHeader}>
              <Text variant="label" color="textMuted">
                Steps · drag to reorder
              </Text>
              <Text variant="caption" color="textFaint">
                {steps.filter((s) => s.title.trim()).length}
                {stepMinutes > 0 ? ` · ~${stepMinutes}m` : ''}
              </Text>
            </View>
            <Text variant="caption" color="textFaint" style={styles.stepsHint}>
              ★ marks an essential step (kept on a rough day). Use ± to set how long each step
              takes.
            </Text>
            <DraggableStepEditor
              steps={steps}
              onReorder={setSteps}
              onEditTitle={editTitle}
              onSetTime={(key) => setTimeForKey(key)}
              onDelete={deleteRow}
              onAdjustDuration={adjustDuration}
              onToggleEssential={toggleEssential}
              onDraggingChange={setDragging}
            />
            <Pressable
              onPress={() => setSteps((prev) => [...prev, newRow()])}
              style={styles.addStep}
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
              <Text variant="caption" color="textFaint">
                {duration === undefined ? `(auto: ~${stepMinutes}m)` : ''}
              </Text>
            </Text>
            <View style={styles.durationRow}>
              <Pressable
                onPress={() => setDuration((d) => Math.max(0, (d ?? stepMinutes) - 5) || undefined)}
                accessibilityLabel="Decrease routine duration"
                style={[styles.durStepBtn, { backgroundColor: theme.colors.backgroundDim }]}
              >
                <Ionicons name="remove" size={20} color={theme.colors.text} />
              </Pressable>
              <Text variant="heading" style={styles.durStepValue}>
                {totalMinutes > 0 ? `${totalMinutes}m` : '–'}
              </Text>
              <Pressable
                onPress={() => setDuration((d) => (d ?? stepMinutes) + 5)}
                accessibilityLabel="Increase routine duration"
                style={[styles.durStepBtn, { backgroundColor: theme.colors.backgroundDim }]}
              >
                <Ionicons name="add" size={20} color={theme.colors.text} />
              </Pressable>
              {duration !== undefined && (
                <Pressable onPress={() => setDuration(undefined)} style={styles.durResetBtn}>
                  <Text variant="caption" color="accentDeep">
                    Auto
                  </Text>
                </Pressable>
              )}
            </View>
          </View>

          {/* Backup / Plan B routine */}
          {backupOptions.length > 0 && (
            <View style={styles.field}>
              <Text variant="label" color="textMuted" style={styles.fieldLabel}>
                Plan B · optional{' '}
                <Text variant="caption" color="textFaint">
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

        <View style={[styles.footer, { borderTopColor: theme.colors.border }]}>
          <Button label={editing ? 'Save changes' : 'Create routine'} onPress={save} />
        </View>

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
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32 },
  field: { marginBottom: 22 },
  fieldLabel: { marginBottom: 8, marginLeft: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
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
  stepsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    marginLeft: 2,
  },
  addStep: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, marginLeft: 2 },
  stepsHint: { marginBottom: 12, marginLeft: 2 },
  durationRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  durStepBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  durStepValue: { minWidth: 56, textAlign: 'center' },
  durResetBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  error: { marginLeft: 2 },
  dayChips: { flexDirection: 'row', gap: 8 },
  dayChip: {
    width: 42,
    height: 36,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
