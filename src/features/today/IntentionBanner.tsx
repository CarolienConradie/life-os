import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { selectTodayMorning, useMorningStore } from '@/store/morningStore';

interface IntentionBannerProps {
  onPress?: () => void;
}

export function IntentionBanner({ onPress }: IntentionBannerProps) {
  const theme = useTheme();
  const entry = useMorningStore(selectTodayMorning);

  if (!entry) return null;

  const intention = entry.dailyIntention?.trim();
  const gratitudes = entry.gratitudeList.filter((g) => g.trim());
  const affirmation = entry.affirmationsUsed[0];

  if (!intention && gratitudes.length === 0 && !affirmation) return null;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.banner,
        {
          backgroundColor: theme.colors.accentSoft,
          borderColor: theme.colors.accent + '33',
        },
        pressed && { opacity: 0.8 },
      ]}
    >
      <Ionicons name="compass-outline" size={16} color={theme.colors.accentDeep} />
      {intention ? (
        <Text variant="body" color="accentDeep" numberOfLines={1} style={styles.text}>
          {intention}
        </Text>
      ) : affirmation ? (
        <Text
          variant="body"
          color="accentDeep"
          numberOfLines={1}
          style={[styles.text, { fontStyle: 'italic' }]}
        >
          "{affirmation}"
        </Text>
      ) : null}
      {gratitudes.length > 0 && (
        <View style={styles.gratitudeDots}>
          {gratitudes.slice(0, 3).map((_, i) => (
            <View key={i} style={[styles.dot, { backgroundColor: theme.colors.accent }]} />
          ))}
        </View>
      )}
      <Ionicons name="checkmark-circle" size={14} color={theme.colors.success} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.xs,
  },
  text: {
    flex: 1,
    fontWeight: '500',
  },
  gratitudeDots: {
    flexDirection: 'row',
    gap: spacing.xs,
    alignItems: 'center',
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    opacity: 0.5,
  },
});
