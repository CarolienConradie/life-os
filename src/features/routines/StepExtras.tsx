import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { RoutineStep } from '@/types';
import { stepLink } from '@/utils';

/**
 * A step's note and its link, under the step you are on: "Ten breaths before
 * anything else" and an Open link for the guided meditation. Nothing when the
 * step has neither. Only an http(s) link is offered.
 */
export function StepExtras({ step, center }: { step: RoutineStep; center?: boolean }) {
  const theme = useTheme();
  const link = stepLink(step);
  if (!step.note && !link) return null;
  return (
    <View style={[styles.wrap, center && styles.center]}>
      {step.note ? (
        <Text variant="caption" color="textMuted" center={center}>
          {step.note}
        </Text>
      ) : null}
      {link && (
        <Pressable
          onPress={() => void Linking.openURL(link)}
          accessibilityRole="link"
          accessibilityLabel={`Open the link for ${step.title}`}
          hitSlop={6}
          style={({ pressed }) => [
            styles.link,
            { borderColor: theme.colors.border },
            pressed && { opacity: theme.interaction.pressedOpacity },
          ]}
        >
          <Ionicons name="open-outline" size={13} color={theme.colors.accentDeep} />
          <Text variant="caption" color="accentDeep">
            Open link
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs, alignItems: 'flex-start' },
  center: { alignItems: 'center' },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing['2xs'],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
