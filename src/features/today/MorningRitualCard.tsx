import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { affirmationOfTheDay } from '@/constants/mindset';
import { radius, spacing } from '@/constants/theme';
import { valueAffirmation } from '@/constants/values';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/store/authStore';
import { selectTodayMorning, useMorningStore } from '@/store/morningStore';
import { selectOrderedValues, useValuesStore } from '@/store/valuesStore';
import { getTimeOfDay, todayISO } from '@/utils';

interface MorningRitualCardProps {
  onOpen: () => void;
}

export function MorningRitualCard({ onOpen }: MorningRitualCardProps) {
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

  const isMorning = getTimeOfDay() === 'morning';

  if (entry) {
    return null;
  }

  return (
    <Card onPress={onOpen} padding={18} style={!isMorning ? { opacity: 0.85 } : undefined}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="partly-sunny-outline" size={18} color={theme.colors.accentDeep} />
        </View>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          Start your morning
        </Text>
        <View style={[styles.badge, { backgroundColor: theme.colors.accentSoft }]}>
          <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
            Begin
          </Text>
        </View>
      </View>

      <Text variant="serif" color="text" style={styles.affirmation}>
        "{affirmation}"
      </Text>

      <View style={styles.hintRow}>
        <Ionicons name="leaf-outline" size={13} color={theme.colors.textFaint} />
        <Text variant="caption" color="textFaint">
          Gratitude · Affirmation · Intention
        </Text>
      </View>
    </Card>
  );
}

/** Retained but unused — superseded by MorningArtifacts on the redesigned
 *  dashboard. Kept per the no-delete policy. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function DoneState({
  entry,
  affirmation,
}: {
  entry: NonNullable<ReturnType<typeof selectTodayMorning>>;
  affirmation: string;
}) {
  const theme = useTheme();
  const gratitudes = entry.gratitudeList.filter((g) => g.trim());
  const displayAffirmation = entry.affirmationsUsed[0] ?? affirmation;
  const intention = entry.dailyIntention?.trim();

  return (
    <Card padding={18}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="partly-sunny-outline" size={18} color={theme.colors.accentDeep} />
        </View>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          This morning
        </Text>
        <View style={[styles.badge, { backgroundColor: theme.colors.successSoft }]}>
          <Ionicons name="checkmark" size={13} color={theme.colors.success} />
          <Text variant="caption" style={{ color: theme.colors.success, fontWeight: '600' }}>
            Done
          </Text>
        </View>
      </View>

      {intention.length > 0 && (
        <View style={styles.intentionRow}>
          <Ionicons name="compass-outline" size={15} color={theme.colors.accentDeep} />
          <Text variant="bodyStrong" color="accentDeep" numberOfLines={1} style={{ flex: 1 }}>
            {intention}
          </Text>
        </View>
      )}

      <View style={styles.compactMeta}>
        {gratitudes.length > 0 && (
          <View style={styles.metaChip}>
            <Ionicons name="leaf-outline" size={12} color={theme.colors.accent} />
            <Text variant="caption" color="textMuted">
              {gratitudes.length} gratitude{gratitudes.length > 1 ? 's' : ''}
            </Text>
          </View>
        )}
        <View style={styles.metaChip}>
          <Ionicons name="sparkles-outline" size={12} color={theme.colors.accent} />
          <Text variant="caption" color="textMuted" numberOfLines={1} style={{ flex: 1 }}>
            {displayAffirmation.length > 40
              ? displayAffirmation.slice(0, 40) + '…'
              : displayAffirmation}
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
  affirmation: { lineHeight: 28, marginBottom: spacing.md },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: spacing['xs+'] },
  intentionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  compactMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.xs },
  metaChip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
