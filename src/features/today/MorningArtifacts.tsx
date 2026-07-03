import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { useTheme } from '@/hooks/useTheme';
import { useMorningStore, selectTodayMorning } from '@/store/morningStore';

interface MorningArtifactsProps {
  /** Layout variant. `strip` is a compact horizontal card (mobile / tablet top).
   *  `panel` is a taller vertical card (desktop right column). */
  variant?: 'strip' | 'panel';
}

/**
 * Persistent reminder of the morning's intention, gratitudes, and affirmation.
 * Renders nothing until a morning entry exists for today. On the strip variant
 * the gratitudes and affirmation collapse behind a toggle to save space.
 */
export function MorningArtifacts({ variant = 'strip' }: MorningArtifactsProps) {
  const theme = useTheme();
  const entry = useMorningStore(selectTodayMorning);
  const [expanded, setExpanded] = useState(false);

  if (!entry) return null;

  const gratitudes = (entry.gratitudeList ?? []).filter(Boolean);
  const affirmations = entry.affirmationsUsed ?? [];
  const firstAffirmation = entry.customAffirmations?.[0] ?? affirmations[0];

  const showFull = variant === 'panel' || expanded;

  return (
    <Card
      padding={variant === 'panel' ? 20 : 16}
      style={variant === 'panel' ? styles.panelCard : styles.stripCard}
    >
      <View style={styles.header}>
        <View style={[styles.iconWrap, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="partly-sunny" size={16} color={theme.colors.accentDeep} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="caption" color="textMuted" style={styles.kicker}>
            THIS MORNING
          </Text>
          {entry.dailyIntention ? (
            <Text variant="bodyStrong" numberOfLines={variant === 'panel' ? 3 : 2}>
              {entry.dailyIntention}
            </Text>
          ) : (
            <Text variant="body" color="textMuted">
              Morning ritual done
            </Text>
          )}
        </View>
        {variant === 'strip' && (gratitudes.length > 0 || firstAffirmation) && (
          <Pressable
            onPress={() => setExpanded((v) => !v)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={expanded ? 'Collapse morning details' : 'Expand morning details'}
          >
            <Ionicons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={theme.colors.textMuted}
            />
          </Pressable>
        )}
      </View>

      {showFull && gratitudes.length > 0 && (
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

      {showFull && firstAffirmation && (
        <View style={styles.section}>
          <Text variant="caption" color="textMuted" style={styles.kicker}>
            AFFIRMATION
          </Text>
          <Text variant="serif" style={{ color: theme.colors.text, marginTop: 4 }}>
            {firstAffirmation}
          </Text>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  panelCard: {
    gap: 14,
  },
  stripCard: {
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kicker: {
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    fontSize: 10,
    marginBottom: 2,
  },
  section: {
    gap: 4,
  },
  gratitudes: {
    gap: 6,
  },
  gratitudeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 8,
  },
});
