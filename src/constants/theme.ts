import { Platform } from 'react-native';

import { darkColors, lightColors, ThemeColors } from './colors';

/**
 * Spacing scale (4pt base). Generous by default — calm interfaces breathe.
 */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
  '4xl': 40,
  '5xl': 56,
  '6xl': 72,
} as const;

/**
 * Corner radii — soft, premium.
 */
export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 28,
  full: 999,
} as const;

/**
 * Typography. A single system family, differentiated by weight and spacing.
 * `serif` is reserved for reflective / editorial moments (reflections, quotes).
 */
const fontFamily = {
  regular: Platform.select({ ios: 'System', default: 'sans-serif' }),
  serif: Platform.select({ ios: 'Georgia', default: 'serif' }),
} as const;

export const typography = {
  fontFamily,
  display: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700' as const,
    letterSpacing: -0.5,
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700' as const,
    letterSpacing: -0.3,
  },
  heading: {
    fontSize: 19,
    lineHeight: 25,
    fontWeight: '600' as const,
    letterSpacing: -0.2,
  },
  subheading: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600' as const,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400' as const,
  },
  bodyStrong: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600' as const,
  },
  caption: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400' as const,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600' as const,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
  },
  serif: {
    fontSize: 20,
    lineHeight: 30,
    fontWeight: '400' as const,
    fontFamily: fontFamily.serif,
  },
} as const;

/**
 * Soft, low-contrast shadows. Premium surfaces lift gently, never harshly.
 */
export const shadow = {
  none: {},
  sm: Platform.select({
    ios: {
      shadowColor: '#2C2A26',
      shadowOpacity: 0.05,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
    },
    android: { elevation: 1 },
    web: {
      boxShadow: '0 1px 6px rgba(44,42,38,0.06)',
    },
    default: {},
  }),
  md: Platform.select({
    ios: {
      shadowColor: '#2C2A26',
      shadowOpacity: 0.07,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
    },
    android: { elevation: 3 },
    web: {
      boxShadow: '0 4px 14px rgba(44,42,38,0.08)',
    },
    default: {},
  }),
  lg: Platform.select({
    ios: {
      shadowColor: '#2C2A26',
      shadowOpacity: 0.1,
      shadowRadius: 28,
      shadowOffset: { width: 0, height: 12 },
    },
    android: { elevation: 6 },
    web: {
      boxShadow: '0 8px 28px rgba(44,42,38,0.12)',
    },
    default: {},
  }),
} as const;

export interface Theme {
  colors: ThemeColors;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
  shadow: typeof shadow;
  isDark: boolean;
}

export const lightTheme: Theme = {
  colors: lightColors,
  spacing,
  radius,
  typography,
  shadow,
  isDark: false,
};

export const darkTheme: Theme = {
  colors: darkColors,
  spacing,
  radius,
  typography,
  shadow,
  isDark: true,
};

export type ThemeMode = 'light' | 'dark' | 'system';
