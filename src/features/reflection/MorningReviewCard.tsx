import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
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
 * Read-only recap of this morning's mindset shown at the top of the daily
 * reflection: gratitude, the affirmation in play, and the day's intention.
 * Closes the loop between morning framing and evening review.
 */
export function MorningReviewCard({ onStartMorning }: { onStartMorning: () => void }) {
  const theme = useTheme();
  const entry = useMorningStore(selectTodayMorning);
  const profile = useAuthStore((s) => s.profile);
  const orderedValues = useValuesStore(selectOrderedValues);

  if (!entry) {
    return (
      <Card tone="muted" padding={16}>
        <Text variant="label" color="textMuted" style={styles.label}>
          Morning review
        </Text>
        <Text variant="body" color="textMuted" style={styles.emptyText}>
          You haven’t set your morning mindset today. It’s never too late to ground yourself.
        </Text>
        <Button
          label="Open morning mindset"
          variant="secondary"
          size="sm"
          icon="partly-sunny-outline"
          fullWidth={false}
          onPress={onStartMorning}
        />
      </Card>
    );
  }

  const gratitude = entry.gratitudeList.filter((g) => g.trim());
  const affirmation =
    entry.affirmationsUsed[0] ??
    affirmationOfTheDay(
      todayISO(),
      profile?.customAffirmations ?? [],
      profile?.favoriteAffirmations ?? [],
      orderedValues.map((v) => valueAffirmation(v.name)),
    );

  return (
    <Card padding={18}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="partly-sunny-outline" size={16} color={theme.colors.accentDeep} />
        </View>
        <Text variant="label" color="textMuted">
          This morning
        </Text>
      </View>

      {gratitude.length > 0 && (
        <View style={styles.block}>
          <Text variant="caption" color="textMuted" style={styles.blockLabel}>
            Grateful for
          </Text>
          {gratitude.map((g, i) => (
            <View key={i} style={styles.gratitudeItem}>
              <Ionicons name="leaf-outline" size={13} color={theme.colors.accent} />
              <Text variant="body" style={{ flex: 1 }}>
                {g}
              </Text>
            </View>
          ))}
        </View>
      )}

      <Divider />

      <View style={styles.block}>
        <Text variant="caption" color="textMuted" style={styles.blockLabel}>
          Affirmation
        </Text>
        <Text variant="serif" color="text" style={styles.affirmation}>
          “{affirmation}”
        </Text>
      </View>

      {entry.dailyIntention.trim().length > 0 && (
        <>
          <Divider />
          <View style={styles.block}>
            <Text variant="caption" color="textMuted" style={styles.blockLabel}>
              Today’s intention
            </Text>
            <View style={styles.intentionRow}>
              <Ionicons name="compass-outline" size={15} color={theme.colors.accentDeep} />
              <Text variant="bodyStrong" color="accentDeep" style={{ flex: 1 }}>
                {entry.dailyIntention}
              </Text>
            </View>
          </View>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  label: { marginBottom: spacing.sm },
  emptyText: { marginBottom: spacing['md+'] },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    marginBottom: spacing.md,
  },
  icon: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  block: { paddingVertical: spacing.md, gap: spacing['xs+'] },
  blockLabel: {},
  gratitudeItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  affirmation: { lineHeight: 26 },
  intentionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
