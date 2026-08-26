import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { Text } from '@/components/Text';
import { affirmationOfTheDay } from '@/constants/mindset';
import { radius, spacing } from '@/constants/theme';
import { valueAffirmation } from '@/constants/values';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/store/authStore';
import { selectTodayMorning, useMorningStore } from '@/store/morningStore';
import { selectOrderedValues, useValuesStore } from '@/store/valuesStore';
import { todayISO } from '@/utils';

/**
 * Dashboard "Morning Mindset Card": the affirmation of the day plus today's
 * gratitude and intention status. Calm and grounding — an invitation, never a
 * nag. Tapping opens the ritual.
 */
export function MorningMindsetCard({ onOpen }: { onOpen: () => void }) {
  const theme = useTheme();
  const entry = useMorningStore(selectTodayMorning);
  const profile = useAuthStore((s) => s.profile);
  const orderedValues = useValuesStore(selectOrderedValues);

  const affirmation = affirmationOfTheDay(
    todayISO(),
    profile?.customAffirmations ?? [],
    profile?.favoriteAffirmations ?? [],
    orderedValues.map((v) => valueAffirmation(v.name)),
  );
  const done = !!entry;
  const gratitudeCount = entry?.gratitudeList.filter((g) => g.trim()).length ?? 0;
  const intention = entry?.dailyIntention?.trim();

  return (
    <Card onPress={onOpen} padding={18}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="partly-sunny-outline" size={18} color={theme.colors.accentDeep} />
        </View>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          Morning mindset
        </Text>
        {done ? (
          <View style={[styles.badge, { backgroundColor: theme.colors.successSoft }]}>
            <Ionicons name="checkmark" size={13} color={theme.colors.success} />
            <Text variant="caption" style={{ color: theme.colors.success, fontWeight: '600' }}>
              Done
            </Text>
          </View>
        ) : (
          <View style={[styles.badge, { backgroundColor: theme.colors.accentSoft }]}>
            <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
              Begin
            </Text>
          </View>
        )}
      </View>

      <Text variant="serif" color="text" style={styles.affirmation}>
        “{affirmation}”
      </Text>

      <Divider spacing={0} />

      <View style={styles.statusRow}>
        <View style={styles.status}>
          <Ionicons name="leaf-outline" size={15} color={theme.colors.textMuted} />
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            {gratitudeCount > 0
              ? `${gratitudeCount} gratitude${gratitudeCount === 1 ? '' : 's'}`
              : 'Add gratitude'}
          </Text>
        </View>
        <View style={[styles.status, styles.statusRight]}>
          <Ionicons name="compass-outline" size={15} color={theme.colors.textMuted} />
          <Text
            variant="caption"
            color={intention ? 'textSecondary' : 'textMuted'}
            numberOfLines={1}
          >
            {intention ? intention : 'Set intention'}
          </Text>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing['md+'],
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing['sm+'],
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
  },
  affirmation: { lineHeight: 28, marginBottom: spacing.lg },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing['md+'],
    gap: spacing.md,
  },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing['xs+'], flex: 1 },
  statusRight: { justifyContent: 'flex-end' },
});
