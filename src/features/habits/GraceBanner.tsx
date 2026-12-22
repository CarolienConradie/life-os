import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useGraceMode } from '@/hooks/useGraceMode';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore } from '@/store/settingsStore';

/**
 * A calm, self-hiding banner shown only while "Go easy on me" is on, to reframe
 * expectations — consistency over perfection. Pairs with grace-aware streaks so
 * the message is true: resting really won't break them.
 */
export function GraceBanner() {
  const theme = useTheme();
  const { active } = useGraceMode();
  const endGrace = useSettingsStore((s) => s.set);

  if (!active) return null;

  return (
    <Card padding={14} style={[styles.wrap, { backgroundColor: theme.colors.accentSoft }]}>
      <View style={styles.row}>
        <Ionicons name="heart-outline" size={16} color={theme.colors.accentDeep} />
        <Text variant="caption" color="accentDeep" style={{ flex: 1 }}>
          Taking it easy this week. Missed days won’t break your streaks.
        </Text>
        <Pressable
          onPress={() => endGrace({ graceFrom: undefined, graceUntil: undefined })}
          accessibilityRole="button"
          accessibilityLabel="End go easy on me"
          hitSlop={theme.interaction.hitSlop}
        >
          <Text variant="caption" color="accentDeep" style={styles.end}>
            I’m good
          </Text>
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] },
  end: { textDecorationLine: 'underline' },
});
