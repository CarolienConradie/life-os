import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useGraceMode } from '@/hooks/useGraceMode';
import { useTheme } from '@/hooks/useTheme';

/**
 * A calm, self-hiding banner that appears only during a grace phase (period /
 * late-luteal) to reframe expectations — consistency over perfection. Pairs with
 * grace-aware streaks so the message is true: resting really won't break them.
 */
export function GraceBanner() {
  const theme = useTheme();
  const { active, level } = useGraceMode();

  if (!active) return null;

  const message =
    level === 'extra'
      ? 'You’re in your period — consistency over perfection. Resting won’t break your streaks.'
      : 'A lower-energy phase. Lower the bar where you can, and be kind to yourself.';

  return (
    <Card padding={14} style={[styles.wrap, { backgroundColor: theme.colors.accentSoft }]}>
      <View style={styles.row}>
        <Ionicons name="heart-outline" size={16} color={theme.colors.accentDeep} />
        <Text variant="caption" color="accentDeep" style={{ flex: 1 }}>
          {message}
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] },
});
