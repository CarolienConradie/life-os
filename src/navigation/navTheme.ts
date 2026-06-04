import { DefaultTheme, DarkTheme, Theme as NavTheme } from '@react-navigation/native';

import { Theme } from '@/constants/theme';

/** Bridges our design tokens into React Navigation's theme shape. */
export function toNavTheme(theme: Theme): NavTheme {
  const base = theme.isDark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: theme.colors.accent,
      background: theme.colors.background,
      card: theme.colors.surface,
      text: theme.colors.text,
      border: theme.colors.border,
      notification: theme.colors.danger,
    },
  };
}
