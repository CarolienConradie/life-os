import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { selectTodayMorning, useMorningStore } from '@/store/morningStore';

interface IntentionPillProps {
  onPress?: () => void;
}

/**
 * Always-visible eye-level reminder of today's morning intention. Renders
 * nothing when no intention is set (the MorningRitualCard prompts the user to
 * set one). The serif face is deliberate — it's a "reflective moment" surface,
 * matching the app's convention of Georgia for meaning-carrying text.
 */
export function IntentionPill({ onPress }: IntentionPillProps) {
  const theme = useTheme();
  const entry = useMorningStore(selectTodayMorning);
  const intention = entry?.dailyIntention?.trim();

  if (!intention) return null;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Today's intention: ${intention}. Tap to edit.`}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
        },
        pressed && { opacity: 0.85 },
      ]}
    >
      <View style={[styles.iconDot, { backgroundColor: theme.colors.accentSoft }]}>
        <Ionicons name="sparkles-outline" size={12} color={theme.colors.accentDeep} />
      </View>
      <Text
        variant="serif"
        numberOfLines={1}
        style={[styles.text, { color: theme.colors.text, fontSize: 15, lineHeight: 22 }]}
      >
        {intention}
      </Text>
      {onPress && (
        <Text variant="caption" color="textFaint" style={styles.edit}>
          edit
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingHorizontal: spacing.md,
    paddingVertical: spacing['sm+'],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  iconDot: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    fontStyle: 'italic',
  },
  edit: {
    fontWeight: '500',
  },
});
