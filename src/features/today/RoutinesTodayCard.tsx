import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { ProgressRing } from '@/components/ProgressRing';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import {
  routineAppliesToday,
  routineProgress,
  routineTotalMinutes,
  selectActiveRoutines,
  useRoutinesStore,
} from '@/store/routinesStore';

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
  const now = new Date();
  const todays = routines.filter((r) => r.steps.length > 0 && routineAppliesToday(r, now));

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
    <Card padding={spacing.lg}>
      <Text variant="label" color="textMuted" style={styles.heading}>
        Routines today
      </Text>
      <View style={styles.list}>
        {todays.map((r) => {
          const progress = routineProgress(r);
          const complete = progress >= 1;
          const handled = r.completedStepIds.length + (r.skippedStepIds?.length ?? 0);
          const minutes = routineTotalMinutes(r);
          return (
            <Pressable
              key={r.id}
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
                color={complete ? theme.colors.success : theme.colors.accent}
                label={complete ? '✓' : ''}
                labelSize={13}
              />
              <View style={styles.body}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {r.name}
                </Text>
                <Text variant="caption" color="textMuted">
                  {complete ? 'Done' : `${handled}/${r.steps.length} steps`}
                  {minutes > 0 ? ` · ~${minutes}m` : ''}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  heading: { marginBottom: spacing.sm },
  list: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  body: { flex: 1, gap: 2 },
  build: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
});
