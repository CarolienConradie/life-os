import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Routine } from '@/types';
import type { RoughDayOffer } from '@/utils/roughDayOffer';

interface RoughDayOfferCardProps {
  offer: RoughDayOffer;
  /** Plan B, when there is one to switch to. */
  planB: Routine | null;
  accent: string;
  onEssentials: () => void;
  onPlanB: () => void;
  onKeepGoing: () => void;
}

/**
 * "Running 20 min behind. Essentials only · 18 min · Ten-minute reset · Keep
 * going." One quiet card above the step, in the player and in focus mode. It
 * states the clock and offers the lighter ways through; it never says late, and
 * Keep going is as much an answer as either of the others.
 */
export function RoughDayOfferCard({
  offer,
  planB,
  accent,
  onEssentials,
  onPlanB,
  onKeepGoing,
}: RoughDayOfferCardProps) {
  const theme = useTheme();
  const minutes = offer.essentials?.minutes;
  return (
    <View
      style={[
        styles.card,
        { borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
      ]}
    >
      <View style={styles.headline}>
        <Ionicons name="compass-outline" size={16} color={accent} />
        <Text variant="bodyStrong" style={styles.headlineText}>
          {offer.headline}
        </Text>
      </View>
      <View style={styles.options}>
        {offer.essentials && (
          <Option
            icon="star"
            iconColor={accent}
            label={minutes ? `Essentials only · ${minutes} min` : 'Essentials only'}
            accessibilityLabel={
              minutes ? `Essentials only, about ${minutes} minutes` : 'Essentials only'
            }
            onPress={onEssentials}
          />
        )}
        {planB && (
          <Option
            icon="swap-horizontal"
            label={planB.name}
            accessibilityLabel={`Switch to ${planB.name}`}
            onPress={onPlanB}
          />
        )}
        <Pressable
          onPress={onKeepGoing}
          accessibilityRole="button"
          accessibilityLabel="Keep going with the whole routine"
          hitSlop={8}
          style={({ pressed }) => [
            styles.keepGoing,
            pressed && { opacity: theme.interaction.pressedOpacity },
          ]}
        >
          <Text variant="caption" color="textMuted">
            Keep going
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function Option({
  icon,
  iconColor,
  label,
  accessibilityLabel,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.option,
        { borderColor: theme.colors.border, backgroundColor: theme.colors.background },
        pressed && { opacity: theme.interaction.pressedOpacity },
      ]}
    >
      <Ionicons name={icon} size={13} color={iconColor ?? theme.colors.textMuted} />
      <Text variant="caption" color="textSecondary" numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.lg,
  },
  headline: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headlineText: { flex: 1 },
  options: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: '100%',
  },
  keepGoing: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
});
