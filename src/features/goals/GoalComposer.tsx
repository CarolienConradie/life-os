import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { Text } from '@/components/Text';
import { GOAL_HORIZONS, GOAL_TYPES, horizonRank, targetDatePresets } from '@/constants/goals';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useGoalsStore } from '@/store/goalsStore';
import { selectOrderedValues, useValuesStore } from '@/store/valuesStore';
import type { Goal, GoalHorizon, GoalType } from '@/types';
import { createId, goalSchema, zodResolver } from '@/utils';

interface GoalComposerProps {
  visible: boolean;
  onClose: () => void;
  goal?: Goal | null;
}

interface FormValues {
  title: string;
  description: string;
}

interface MilestoneRow {
  key: string;
  title: string;
}

const newRow = (): MilestoneRow => ({ key: createId('ms'), title: '' });

export function GoalComposer({ visible, onClose, goal }: GoalComposerProps) {
  const theme = useTheme();
  const add = useGoalsStore((s) => s.add);
  const update = useGoalsStore((s) => s.update);
  const editing = !!goal;
  const presets = targetDatePresets();

  const values = useValuesStore(selectOrderedValues);
  const goals = useGoalsStore((s) => s.goals);

  const [type, setType] = useState<GoalType>('growth');
  const [horizon, setHorizon] = useState<GoalHorizon>('quarter');
  const [valueId, setValueId] = useState<string | undefined>(undefined);
  const [parentGoalId, setParentGoalId] = useState<string | undefined>(undefined);
  const [targetDate, setTargetDate] = useState<string | undefined>(undefined);

  // Eligible parents = goals at a strictly higher horizon (week rolls up to
  // month/quarter/…). The horizon rule alone makes rollup cycles impossible.
  const parentCandidates = useMemo(
    () =>
      goals.filter(
        (g) =>
          g.id !== goal?.id &&
          g.status !== 'archived' &&
          horizonRank(g.horizon) < horizonRank(horizon),
      ),
    [goals, goal?.id, horizon],
  );

  // If the horizon changes so the chosen parent is no longer higher, drop it.
  useEffect(() => {
    setParentGoalId((cur) =>
      cur && !parentCandidates.some((g) => g.id === cur) ? undefined : cur,
    );
  }, [parentCandidates]);
  const [milestones, setMilestones] = useState<MilestoneRow[]>([newRow(), newRow()]);

  const { control, handleSubmit, reset, formState } = useForm<FormValues>({
    resolver: zodResolver(goalSchema),
    defaultValues: { title: '', description: '' },
  });

  useEffect(() => {
    if (!visible) return;
    setType(goal?.type ?? 'growth');
    setHorizon(goal?.horizon ?? 'quarter');
    setValueId(goal?.valueId);
    setParentGoalId(goal?.parentGoalId);
    setTargetDate(goal?.targetDate);
    setMilestones([newRow(), newRow()]);
    reset({ title: goal?.title ?? '', description: goal?.description ?? '' });
  }, [visible, goal, reset]);

  async function onSubmit(formValues: FormValues) {
    if (editing && goal) {
      await update(goal.id, {
        title: formValues.title.trim(),
        description: formValues.description.trim() || undefined,
        type,
        horizon,
        valueId,
        parentGoalId,
        targetDate,
      });
    } else {
      await add({
        title: formValues.title,
        description: formValues.description || undefined,
        type,
        horizon,
        valueId,
        parentGoalId,
        targetDate,
        milestones: milestones.filter((m) => m.title.trim()).map((m) => ({ title: m.title })),
      });
    }
    onClose();
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        onPress={onClose}
      />
      <SafeAreaView edges={['bottom']} style={styles.sheetWrap} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: theme.colors.surface }]}>
          <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
          <View style={styles.header}>
            <Text variant="heading">{editing ? 'Edit goal' : 'New goal'}</Text>
            <IconButton
              icon="close"
              tone="soft"
              size={18}
              onPress={onClose}
              accessibilityLabel="Close"
            />
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.form}>
              <Controller
                control={control}
                name="title"
                render={({ field: { onChange, value, onBlur } }) => (
                  <Input
                    placeholder="e.g. Run a half marathon"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    error={formState.errors.title?.message}
                  />
                )}
              />
              <Controller
                control={control}
                name="description"
                render={({ field: { onChange, value, onBlur } }) => (
                  <Input
                    placeholder="Why does this matter to you? (optional)"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    multiline
                  />
                )}
              />

              <Field label="Type">
                <View style={styles.chips}>
                  {GOAL_TYPES.map((t) => (
                    <Chip
                      key={t.id}
                      label={t.label}
                      icon={t.icon as keyof typeof Ionicons.glyphMap}
                      tone={t.color}
                      selected={type === t.id}
                      onPress={() => setType(t.id)}
                    />
                  ))}
                </View>
              </Field>

              <Field label="Time horizon">
                <View style={styles.chips}>
                  {GOAL_HORIZONS.map((h) => (
                    <Chip
                      key={h.id}
                      label={h.label}
                      selected={horizon === h.id}
                      onPress={() => setHorizon(h.id)}
                    />
                  ))}
                </View>
              </Field>

              {parentCandidates.length > 0 && (
                <Field label="Rolls up to">
                  <View style={styles.chips}>
                    <Chip
                      label="Nothing"
                      selected={!parentGoalId}
                      onPress={() => setParentGoalId(undefined)}
                    />
                    {parentCandidates.map((g) => (
                      <Chip
                        key={g.id}
                        label={g.title}
                        selected={parentGoalId === g.id}
                        onPress={() => setParentGoalId(g.id)}
                      />
                    ))}
                  </View>
                </Field>
              )}

              {values.length > 0 && (
                <Field label="Serves which value?">
                  <View style={styles.chips}>
                    <Chip label="None" selected={!valueId} onPress={() => setValueId(undefined)} />
                    {values.map((v) => (
                      <Chip
                        key={v.id}
                        label={v.name}
                        selected={valueId === v.id}
                        onPress={() => setValueId(v.id)}
                      />
                    ))}
                  </View>
                </Field>
              )}

              <Field label="Target date">
                <View style={styles.chips}>
                  {presets.map((p) => (
                    <Chip
                      key={p.label}
                      label={p.label}
                      selected={targetDate === p.value}
                      onPress={() => setTargetDate(p.value)}
                    />
                  ))}
                </View>
              </Field>

              {!editing && (
                <Field label="First milestones (optional)">
                  <View style={styles.milestones}>
                    {milestones.map((row, i) => (
                      <View key={row.key} style={styles.msRow}>
                        <View
                          style={[styles.msIndex, { backgroundColor: theme.colors.backgroundDim }]}
                        >
                          <Text variant="caption" color="textMuted">
                            {i + 1}
                          </Text>
                        </View>
                        <Input
                          containerStyle={{ flex: 1 }}
                          placeholder={`Milestone ${i + 1}`}
                          value={row.title}
                          onChangeText={(t) =>
                            setMilestones((prev) =>
                              prev.map((m) => (m.key === row.key ? { ...m, title: t } : m)),
                            )
                          }
                        />
                        {milestones.length > 1 && (
                          <IconButton
                            icon="remove-circle-outline"
                            size={20}
                            color={theme.colors.textMuted}
                            onPress={() =>
                              setMilestones((prev) => prev.filter((m) => m.key !== row.key))
                            }
                            accessibilityLabel="Remove milestone"
                          />
                        )}
                      </View>
                    ))}
                  </View>
                  <Pressable
                    onPress={() => setMilestones((prev) => [...prev, newRow()])}
                    style={styles.addMs}
                  >
                    <Ionicons name="add" size={16} color={theme.colors.accentDeep} />
                    <Text variant="bodyStrong" color="accentDeep">
                      Add milestone
                    </Text>
                  </Pressable>
                </Field>
              )}

              <Button
                label={editing ? 'Save changes' : 'Create goal'}
                onPress={handleSubmit(onSubmit)}
                style={styles.submit}
              />
            </View>
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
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
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing['sm+'],
    paddingBottom: spacing.lg,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.full,
    // colour applied inline from the theme (see the handle View)
    marginBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  form: { gap: spacing.xl, paddingBottom: spacing.md },
  fieldLabel: { marginBottom: spacing.sm, marginLeft: spacing['2xs'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  milestones: { gap: spacing['sm+'] },
  msRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  msIndex: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addMs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['xs+'],
    marginTop: spacing.md,
    marginLeft: spacing['2xs'],
  },
  submit: { marginTop: spacing.sm },
});
