import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore } from '@/store/settingsStore';
import { useToday } from '@/store/todayStore';
import { addDays } from '@/utils';

import { reviewDueOn, weekStartOf } from './weeklyReview';

/**
 * Today's quiet offer of the weekly review, on the day the week starts — gone
 * once it's done this week, or put off until the next.
 */
export function WeeklyReviewCard({ onStart }: { onStart: () => void }) {
  const theme = useTheme();
  const today = useToday();
  const weekStartDay = useSettingsStore((s) => s.dateTimePrefs.weekStartDay);
  const lastReviewed = useSettingsStore((s) => s.lastWeeklyReviewAt);
  const putOffUntil = useSettingsStore((s) => s.reviewSnoozedUntil);
  const putOff = useSettingsStore((s) => s.putOffWeeklyReview);
  if (!reviewDueOn(today, weekStartDay, lastReviewed, putOffUntil)) return null;

  return (
    <View
      style={[
        styles.card,
        { borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
      ]}
    >
      <Ionicons name="calendar-clear-outline" size={20} color={theme.colors.accentDeep} />
      <View style={{ flex: 1, gap: spacing['2xs'] }}>
        <Text variant="bodyStrong">A new week</Text>
        <Text variant="caption" color="textMuted">
          A few minutes: what’s overdue, what keeps moving, what the week holds.
        </Text>
      </View>
      <View style={styles.actions}>
        <Pressable
          onPress={onStart}
          accessibilityRole="button"
          accessibilityLabel="Start the weekly review"
          style={({ pressed }) => [
            styles.start,
            { backgroundColor: theme.colors.accentSoft },
            pressed && { opacity: theme.interaction.pressedOpacity },
          ]}
        >
          <Text variant="caption" color="accentDeep" style={{ fontWeight: '700' }}>
            Review
          </Text>
        </Pressable>
        <Pressable
          // Until the week is over: it's offered again when the next begins.
          onPress={() => putOff(addDays(weekStartOf(today, weekStartDay), 6))}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Not this week"
        >
          <Text variant="caption" color="textMuted">
            Not this week
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    // Its own space: nothing is left behind on the days it isn't offered.
    marginBottom: spacing.lg,
    maxWidth: 720,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  start: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.full },
});
