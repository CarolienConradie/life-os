import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { selectTodayMorning, useMorningStore } from '@/store/morningStore';

/**
 * Persistent reminder of the morning's intention, gratitudes, and affirmation.
 * Renders nothing until a morning entry exists for today. All three artifacts
 * are shown in full — the reflection is worth rereading, not hiding.
 */
export function MorningArtifacts() {
  const theme = useTheme();
  const entry = useMorningStore(selectTodayMorning);

  if (!entry) return null;

  const gratitudes = (entry.gratitudeList ?? []).filter(Boolean);
  const affirmations = entry.affirmationsUsed ?? [];
  const affirmation = entry.customAffirmations?.[0] ?? affirmations[0];

  return (
    <Card padding={16} style={styles.card}>
      <View style={styles.header}>
        <View style={[styles.iconWrap, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="partly-sunny" size={16} color={theme.colors.accentDeep} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="caption" color="textMuted" style={styles.kicker}>
            THIS MORNING
          </Text>
          {entry.dailyIntention ? (
            <Text variant="bodyStrong" numberOfLines={2}>
              {entry.dailyIntention}
            </Text>
          ) : (
            <Text variant="body" color="textMuted">
              Morning ritual done
            </Text>
          )}
        </View>
      </View>

      {gratitudes.length > 0 && (
        <View style={styles.section}>
          <Text variant="caption" color="textMuted" style={styles.kicker}>
            GRATEFUL FOR
          </Text>
          <View style={styles.gratitudes}>
            {gratitudes.map((g, i) => (
              <View key={i} style={styles.gratitudeRow}>
                <View style={[styles.dot, { backgroundColor: theme.colors.accent }]} />
                <Text variant="body" style={{ flex: 1 }}>
                  {g}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {affirmation && (
        <View style={styles.section}>
          <Text variant="caption" color="textMuted" style={styles.kicker}>
            AFFIRMATION
          </Text>
          <Text variant="serif" style={{ color: theme.colors.text, marginTop: spacing.xs }}>
            {affirmation}
          </Text>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kicker: {
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    fontSize: 10,
    marginBottom: spacing['2xs'],
  },
  section: {
    gap: spacing.xs,
  },
  gratitudes: {
    gap: spacing['xs+'],
  },
  gratitudeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing['sm+'],
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: radius.full,
    marginTop: spacing.sm,
  },
});
