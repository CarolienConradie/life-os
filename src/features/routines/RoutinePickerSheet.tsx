import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useRoutineTypeMeta } from '@/hooks/useRoutineTypeMeta';
import { useTheme } from '@/hooks/useTheme';
import type { Routine } from '@/types';

interface RoutinePickerSheetProps {
  visible: boolean;
  title: string;
  /** The routines to choose from (the current routine excluded). */
  routines: Routine[];
  onPick: (routine: Routine) => void;
  onClose: () => void;
}

/** "Do a different routine today" picker — an alternative to the hard-wired
 *  Plan-B swap: lists any other routine the user has, not just the configured
 *  backup. Opening one navigates to its execution flow. */
export function RoutinePickerSheet({
  visible,
  title,
  routines,
  onPick,
  onClose,
}: RoutinePickerSheetProps) {
  return (
    <SheetOrModal visible={visible} onClose={onClose} title={title}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.scroll}>
        {routines.length === 0 ? (
          <EmptyState
            icon="swap-horizontal"
            title="No other routines"
            message="Build another routine for this time of day, then pick it here."
          />
        ) : (
          routines.map((routine) => (
            <PickerRow key={routine.id} routine={routine} onPress={() => onPick(routine)} />
          ))
        )}
      </ScrollView>
    </SheetOrModal>
  );
}

function PickerRow({ routine, onPress }: { routine: Routine; onPress: () => void }) {
  const theme = useTheme();
  const meta = useRoutineTypeMeta(routine.type);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Do ${routine.name} instead`}
      style={({ pressed }) => [
        styles.row,
        pressed && { opacity: theme.interaction.pressedOpacity },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: meta.color + '22' }]}>
        <Ionicons name={meta.icon as keyof typeof Ionicons.glyphMap} size={18} color={meta.color} />
      </View>
      <View style={styles.body}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {routine.name}
        </Text>
        <Text variant="caption" color="textMuted">
          {meta.label} · {routine.steps.length} steps
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={theme.colors.textFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 460 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: spacing['2xs'] },
});
