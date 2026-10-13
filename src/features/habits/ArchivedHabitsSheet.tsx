import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { cadenceLabel } from '@/constants/habits';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { selectArchivedHabits, useHabitsStore } from '@/store/habitsStore';
import type { Habit } from '@/types';
import { animateLayout, haptic } from '@/utils';

interface ArchivedHabitsSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Open a habit's detail — its history is still all there. */
  onOpen: (habit: Habit) => void;
}

/**
 * Habits you have set down, and the way back to them.
 *
 * Archiving used to be one-way in practice: the flag was set, the habit left
 * every list, and nothing on any screen could clear it. The history was never
 * lost — archiving only hides — so restoring is one tap and brings the streak,
 * the heatmap and every past day back with it.
 */
export function ArchivedHabitsSheet({ visible, onClose, onOpen }: ArchivedHabitsSheetProps) {
  const theme = useTheme();
  const archived = useHabitsStore(selectArchivedHabits);
  const unarchive = useHabitsStore((s) => s.unarchive);

  return (
    <SheetOrModal visible={visible} onClose={onClose} title="Archived habits" scroll>
      <View style={styles.body}>
        <Text variant="body" color="textMuted" style={styles.intro}>
          Out of your lists, with their history kept. Restore one to pick it up where it left off.
        </Text>
        {archived.length === 0 ? (
          <Text variant="body" color="textMuted">
            Nothing archived.
          </Text>
        ) : (
          <View style={styles.list}>
            {archived.map((habit) => (
              <View
                key={habit.id}
                style={[styles.row, { borderBottomColor: theme.colors.borderSoft }]}
              >
                <Pressable
                  onPress={() => onOpen(habit)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${habit.name}`}
                  style={styles.identity}
                >
                  <View
                    style={[
                      styles.icon,
                      { backgroundColor: (habit.color || theme.colors.accent) + '22' },
                    ]}
                  >
                    <Ionicons
                      name={(habit.icon as keyof typeof Ionicons.glyphMap) ?? 'sparkles-outline'}
                      size={16}
                      color={habit.color || theme.colors.accent}
                    />
                  </View>
                  <View style={styles.text}>
                    <Text variant="bodyStrong" numberOfLines={1}>
                      {habit.name}
                    </Text>
                    <Text variant="caption" color="textMuted" numberOfLines={1}>
                      {cadenceLabel(habit)} · {habit.completedDates.length} logged
                    </Text>
                  </View>
                </Pressable>
                <Button
                  label="Restore"
                  variant="secondary"
                  size="sm"
                  fullWidth={false}
                  accessibilityLabel={`Restore ${habit.name}`}
                  onPress={() => {
                    haptic.light();
                    animateLayout();
                    void unarchive(habit.id);
                  }}
                />
              </View>
            ))}
          </View>
        )}
      </View>
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  // Sheets pad their own content, as the skip sheet does.
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  intro: { marginBottom: spacing.md },
  list: { gap: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  identity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: spacing['2xs'] },
});
