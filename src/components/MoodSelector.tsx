import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { MOOD_SCALE } from '@/constants/options';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { haptic } from '@/utils';

interface MoodSelectorProps {
  value: number | null;
  onChange: (value: number) => void;
  size?: 'compact' | 'regular';
}

export function MoodSelector({ value, onChange, size = 'regular' }: MoodSelectorProps) {
  const theme = useTheme();
  const isCompact = size === 'compact';

  return (
    <View style={styles.row}>
      {MOOD_SCALE.map((m) => {
        const active = value === m.value;
        return (
          <Pressable
            key={m.value}
            onPress={() => {
              haptic.success();
              onChange(m.value);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Mood: ${m.label}`}
            accessibilityState={{ selected: active }}
            style={[
              styles.item,
              isCompact && styles.itemCompact,
              {
                backgroundColor: active ? theme.colors.accentSoft : 'transparent',
                borderColor: active ? theme.colors.accent : theme.colors.border,
              },
            ]}
          >
            <Text style={[styles.emoji, isCompact && styles.emojiCompact]}>{m.emoji}</Text>
            {!isCompact && (
              <Text
                variant="caption"
                color={active ? 'accentDeep' : 'textMuted'}
                style={{ fontWeight: active ? '600' : '400' }}
              >
                {m.label}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  item: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: spacing.xs,
  },
  itemCompact: { paddingVertical: spacing.sm },
  emoji: { fontSize: 28 },
  emojiCompact: { fontSize: 22 },
});
