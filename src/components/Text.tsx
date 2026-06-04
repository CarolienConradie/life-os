import React from 'react';
import {
  Text as RNText,
  TextProps as RNTextProps,
  TextStyle,
  StyleProp,
} from 'react-native';

import { useTheme } from '@/hooks/useTheme';
import { typography } from '@/constants/theme';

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
 * Typed typography primitive. Pulls scale from the theme so every label is
 * consistent and theme-aware. `fontFamily` is a nested object in some variants
 * (e.g. `serif`) which spreads cleanly into the style.
 */
export function Text({
  variant = 'body',
  color = 'text',
  center,
  style,
  ...rest
}: TextProps) {
  const theme = useTheme();
  const variantStyle = variant === 'serif' ? typography.serif : typography[variant];

  return (
    <RNText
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
