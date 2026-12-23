import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import type { Habit, ISODateString } from '@/types';
import { formatDate, recentNotes, todayISO } from '@/utils';

const SHOWN = 5;

/**
 * The latest notes on a habit, newest first; each opens its day. Nothing at
 * all until there is a note: the heatmap's hint says where they are written.
 */
export function HabitNotesList({
  habit,
  onOpenDay,
}: {
  habit: Habit;
  onOpenDay: (date: ISODateString) => void;
}) {
  const today = todayISO();
  const notes = recentNotes(habit, SHOWN, today);
  if (notes.length === 0) return null;
  const total = Object.keys(habit.notes ?? {}).filter((d) => d <= today).length;

  return (
    <View style={styles.section}>
      <Text variant="label" color="textMuted" style={styles.label}>
        {total > SHOWN ? `Notes · latest ${SHOWN} of ${total}` : 'Notes'}
      </Text>
      <Card padding={4}>
        {notes.map((n, i) => (
          <View key={n.date}>
            {i > 0 && <Divider />}
            <Pressable
              onPress={() => onOpenDay(n.date)}
              accessibilityRole="button"
              accessibilityLabel={`${n.date === today ? 'Today' : formatDate(n.date)}: ${n.text}. Open this day`}
              style={styles.row}
            >
              <Text variant="caption" color="textMuted">
                {n.date === today ? 'Today' : formatDate(n.date)}
              </Text>
              <Text variant="body" color="textSecondary">
                {n.text}
              </Text>
            </Pressable>
          </View>
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing['2xl'], gap: spacing['sm+'] },
  label: { marginLeft: spacing.xs },
  row: { paddingHorizontal: spacing.md, paddingVertical: spacing['sm+'], gap: spacing['2xs'] },
});
