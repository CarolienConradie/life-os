import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { ProgressRing } from '@/components/ProgressRing';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { RoutinePickerSheet } from '@/features/routines/RoutinePickerSheet';
import { useTheme } from '@/hooks/useTheme';
import {
  routineAppliesToday,
  routineProgress,
  routineTotalMinutes,
  selectActiveRoutines,
  useRoutinesStore,
} from '@/store/routinesStore';
import type { Routine } from '@/types';
import { todayISO } from '@/utils';

interface RoutinesTodayCardProps {
  onOpen: (routineId: string) => void;
  onBuild: () => void;
}

/** Side-rail summary of the routines scheduled for today, each with its progress
 *  ring and estimated length. Always visible — unlike the dashboard's single
 *  "right now" card, which only surfaced the routine whose window was current. */
export function RoutinesTodayCard({ onOpen, onBuild }: RoutinesTodayCardProps) {
  const theme = useTheme();
  const routines = useRoutinesStore(selectActiveRoutines);
  const skipToday = useRoutinesStore((s) => s.skipToday);
  const resetCompletion = useRoutinesStore((s) => s.resetCompletion);
  const [pickerFor, setPickerFor] = useState<Routine | null>(null);
  const now = new Date();
  const todays = routines.filter((r) => r.steps.length > 0 && routineAppliesToday(r, now));
  const alternatives = pickerFor ? todays.filter((r) => r.id !== pickerFor.id) : [];

  if (todays.length === 0) {
    return (
      <Card padding={spacing.lg}>
        <Text variant="label" color="textMuted" style={styles.heading}>
          Routines today
        </Text>
        <Pressable
          onPress={onBuild}
          style={({ pressed }) => [styles.build, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel="Build a routine"
        >
          <Ionicons name="add-circle-outline" size={18} color={theme.colors.accentDeep} />
          <Text variant="body" color="accentDeep">
            Build a routine
          </Text>
        </Pressable>
      </Card>
    );
  }

  return (
    <>
      <Card padding={spacing.lg}>
        <Text variant="label" color="textMuted" style={styles.heading}>
          Routines today
        </Text>
        <View style={styles.list}>
          {todays.map((r) => {
            const progress = routineProgress(r);
            const complete = progress >= 1;
            const skipped = r.skippedOn === todayISO();
            const handled = r.completedStepIds.length + (r.skippedStepIds?.length ?? 0);
            const minutes = routineTotalMinutes(r);
            return (
              <View key={r.id} style={styles.item}>
                <Pressable
                  onPress={() => onOpen(r.id)}
                  style={({ pressed }) => [
                    styles.row,
                    pressed && { opacity: theme.interaction.pressedOpacity },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${r.name}, ${handled} of ${r.steps.length} steps`}
                >
                  <ProgressRing
                    progress={progress}
                    size={34}
                    strokeWidth={4}
                    color={
                      skipped
                        ? theme.colors.textFaint
                        : complete
                          ? theme.colors.success
                          : theme.colors.accent
                    }
                    label={complete && !skipped ? '✓' : ''}
                    labelSize={13}
                  />
                  <View style={styles.body}>
                    <Text variant="bodyStrong" numberOfLines={1}>
                      {r.name}
                    </Text>
                    <Text variant="caption" color="textMuted">
                      {skipped
                        ? 'Skipped today'
                        : complete
                          ? 'Done'
                          : `${handled}/${r.steps.length} steps`}
                      {minutes > 0 ? ` · ~${minutes}m` : ''}
                    </Text>
                  </View>
                </Pressable>
                <View style={styles.actions}>
                  {skipped ? (
                    <ActionPill
                      icon="refresh"
                      label="Undo"
                      onPress={() => void resetCompletion(r.id)}
                    />
                  ) : !complete ? (
                    <ActionPill
                      icon="play-skip-forward-outline"
                      label="Skip today"
                      onPress={() => void skipToday(r.id)}
                    />
                  ) : null}
                  <ActionPill
                    icon="swap-horizontal"
                    label="Different routine"
                    onPress={() => setPickerFor(r)}
                  />
                </View>
              </View>
            );
          })}
        </View>
      </Card>

      <RoutinePickerSheet
        visible={pickerFor !== null}
        title={pickerFor ? `Instead of ${pickerFor.name}` : 'Different routine'}
        routines={alternatives}
        onPick={(r) => {
          setPickerFor(null);
          onOpen(r.id);
        }}
        onClose={() => setPickerFor(null)}
      />
    </>
  );
}

function ActionPill({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.pill,
        { borderColor: theme.colors.border },
        pressed && { opacity: theme.interaction.pressedOpacity },
      ]}
    >
      <Ionicons name={icon} size={12} color={theme.colors.textMuted} />
      <Text variant="caption" color="textSecondary">
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heading: { marginBottom: spacing.sm },
  list: { gap: spacing.xs },
  item: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  body: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingLeft: spacing.md },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  build: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
});
