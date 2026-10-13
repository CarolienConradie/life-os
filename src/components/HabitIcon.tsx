import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, Text } from 'react-native';

/**
 * A habit's icon: one of the bundled icons, or any emoji.
 *
 * `habit.icon` is a string, and it is an icon name if the icon font knows it
 * and an emoji otherwise — so a habit can wear "🧘" or "🥾" without a picker
 * shipping a single emoji: every phone's keyboard already has them all. An
 * empty or unknown value falls back to sparkles rather than a blank tile.
 */
export function isIconName(icon: string | undefined): boolean {
  return !!icon && icon in Ionicons.glyphMap;
}

export function HabitIcon({
  icon,
  size,
  color,
}: {
  icon: string | undefined;
  size: number;
  /** Tints an icon. An emoji keeps its own colours. */
  color: string;
}) {
  if (isIconName(icon)) {
    return <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={size} color={color} />;
  }
  if (icon && icon.trim().length > 0) {
    return (
      <Text
        style={[styles.emoji, { fontSize: size * 0.95, lineHeight: size * 1.15 }]}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {icon}
      </Text>
    );
  }
  return <Ionicons name="sparkles-outline" size={size} color={color} />;
}

/**
 * The first emoji in what was typed or pasted, or null. One grapheme, so a
 * family, a flag or a skin tone stays whole, and only something pictographic —
 * a letter typed into the emoji field is not an icon.
 */
export function firstEmoji(text: string): string | null {
  const graphemes =
    typeof Intl !== 'undefined' && 'Segmenter' in Intl
      ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(
          (s) => s.segment,
        )
      : Array.from(text);
  return graphemes.find((g) => /\p{Extended_Pictographic}/u.test(g)) ?? null;
}

const styles = StyleSheet.create({
  emoji: { textAlign: 'center' },
});
