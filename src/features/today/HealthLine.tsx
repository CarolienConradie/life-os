import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useHealthStore } from '@/store/healthStore';
import type { ISODateString } from '@/types';
import { formatHealth } from '@/utils';

/**
 * Last night and today so far, as the phone last sent them. Nothing at all
 * without them: Apple Health is not something to be asked about here.
 */
export function HealthLine({ today, onOpen }: { today: ISODateString; onOpen: () => void }) {
  const theme = useTheme();
  const metrics = useHealthStore((s) => s.days[today]?.metrics);
  const parts = [
    metrics?.asleep && `Slept ${formatHealth('asleep', metrics.asleep)}`,
    metrics?.steps && `${formatHealth('steps', metrics.steps)} steps so far`,
  ].filter(Boolean);
  if (parts.length === 0) return null;

  const text = parts.join(' · ');
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${parts.join(', ')}. Open your health figures`}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
        pressed && { opacity: theme.interaction.pressedOpacity },
      ]}
    >
      <Text variant="body" style={styles.text}>
        {text}
      </Text>
      <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1 },
});
