import React from 'react';
import { StyleProp, Text as RNText, TextProps as RNTextProps, TextStyle } from 'react-native';

import { typography } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

type Variant =
  | 'display'
  | 'title'
  | 'heading'
  | 'subheading'
  | 'body'
  | 'bodyStrong'
  | 'caption'
  | 'label'
  | 'serif';
type ColorToken =
  | 'text'
  | 'textSecondary'
  | 'textMuted'
  | 'textFaint'
  | 'accent'
  | 'accentDeep'
  | 'danger'
  | 'success'
  | 'onPrimary';

interface TextProps extends RNTextProps {
  variant?: Variant;
  color?: ColorToken;
  center?: boolean;
  style?: StyleProp<TextStyle>;
}

/**
 * How far each variant may scale under the OS text-size setting.
 *
 * Uncapped Dynamic Type is the right default for prose but breaks variants
 * whose job is structural: an uppercase `label` inside a chip, or a `display`
 * number in a stat tile, will blow out its container long before the text
 * becomes more readable. Reading text gets the most generous cap; the tighter
 * the variant's container, the tighter the ceiling.
 *
 * These are ceilings, not fixed sizes — everything below the cap scales
 * normally, so most users never reach them.
 */
const MAX_SCALE: Record<Variant, number> = {
  display: 1.4,
  title: 1.4,
  heading: 1.5,
  subheading: 1.5,
  body: 1.8,
  bodyStrong: 1.8,
  caption: 1.8,
  label: 1.4,
  serif: 1.6,
};

/**
 * Typed typography primitive. Pulls scale from the theme so every label is
 * consistent and theme-aware. `fontFamily` is a nested object in some variants
 * (e.g. `serif`) which spreads cleanly into the style.
 */
export function Text({ variant = 'body', color = 'text', center, style, ...rest }: TextProps) {
  const theme = useTheme();
  const variantStyle = variant === 'serif' ? typography.serif : typography[variant];

  return (
    <RNText
      maxFontSizeMultiplier={MAX_SCALE[variant]}
      {...rest}
      style={[
        variantStyle as TextStyle,
        { color: theme.colors[color] },
        center && { textAlign: 'center' },
        style,
      ]}
    />
  );
}
