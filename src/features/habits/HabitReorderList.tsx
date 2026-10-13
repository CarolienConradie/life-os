import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { DraggableList } from '@/components/DraggableList';
import { HabitIcon } from '@/components/HabitIcon';
import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Habit } from '@/types';
import { compareHabitsByPlace, formatTimeLabel, HABIT_DAY_PARTS, habitDayPart } from '@/utils';

/**
 * Putting habits in your own order, a part of the day at a time.
 *
 * Every active habit, whatever the category filter or the day says — an
 * order is one order, and reordering a filtered slice would leave its
 * positions colliding with the habits it could not see. Within each part of
 * the day: drag the handle, or use the arrows, which work from a keyboard and
 * a screen reader where dragging does not. A habit cannot be dragged out of
 * its part of the day; its time decides that.
 */
export function HabitReorderList({
  habits,
  onReorder,
}: {
  habits: Habit[];
  /** Every active habit's id, in the new order. */
  onReorder: (orderedIds: string[]) => void;
}) {
  const theme = useTheme();
  const ordered = [...habits].sort(compareHabitsByPlace);
  const sections = HABIT_DAY_PARTS.map(({ id, label }) => ({
    part: id,
    label,
    items: ordered.filter((h) => habitDayPart(h) === id),
  })).filter((s) => s.items.length > 0);

  /** The whole order, with one section's ids replaced by its new order. */
  const commit = (part: string, sectionIds: string[]) =>
    onReorder(sections.flatMap((s) => (s.part === part ? sectionIds : s.items.map((h) => h.id))));

  const move = (part: string, ids: string[], from: number, to: number) => {
    if (to < 0 || to >= ids.length) return;
    const next = ids.slice();
    const [id] = next.splice(from, 1);
    next.splice(to, 0, id!);
    commit(part, next);
  };

  return (
    <View style={styles.wrap}>
      <Text variant="caption" color="textMuted">
        Drag a habit, or use the arrows. Each stays in its part of the day — its time decides that.
      </Text>
      {sections.map(({ part, label, items }) => {
        const ids = items.map((h) => h.id);
        return (
          <View key={part} style={styles.section}>
            <Text variant="label" color="textMuted">
              {label}
            </Text>
            <Card padding={4}>
              <DraggableList
                items={items}
                keyExtractor={(h) => h.id}
                onReorder={(next) => commit(part, next)}
                renderItem={(habit) => {
                  const index = ids.indexOf(habit.id);
                  return (
                    <View style={styles.row}>
                      <HabitIcon
                        icon={habit.icon}
                        size={18}
                        color={habit.color || theme.colors.accent}
                      />
                      <View style={styles.text}>
                        <Text variant="bodyStrong" numberOfLines={1}>
                          {habit.name}
                        </Text>
                        {habit.reminderTime ? (
                          <Text variant="caption" color="textMuted">
                            {formatTimeLabel(habit.reminderTime)}
                          </Text>
                        ) : null}
                      </View>
                      <IconButton
                        icon="chevron-up"
                        size={16}
                        disabled={index === 0}
                        onPress={() => move(part, ids, index, index - 1)}
                        accessibilityLabel={`Move ${habit.name} up`}
                      />
                      <IconButton
                        icon="chevron-down"
                        size={16}
                        disabled={index === ids.length - 1}
                        onPress={() => move(part, ids, index, index + 1)}
                        accessibilityLabel={`Move ${habit.name} down`}
                      />
                    </View>
                  );
                }}
              />
            </Card>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md, marginTop: spacing.md },
  section: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingRight: spacing.xs,
  },
  text: { flex: 1, minWidth: 0 },
});
