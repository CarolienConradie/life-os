import { Platform, StyleSheet } from 'react-native';

import { darkColors, einkColors, lightColors, ThemeColors } from './colors';

/**
 * Spacing scale (4pt base). Generous by default — calm interfaces breathe.
 */
export const spacing = {
  /** Hairline pairing — icon-to-label, label-to-value. */
  '2xs': 2,
  xs: 4,
  /** Half-steps. The scale is 4pt-based, but 6/10/14 are used ~324 times
   *  across the app — that volume is a convention, not drift, so they are
   *  named rather than rounded away. Reach for the whole step first; a `+`
   *  step is for when a full 4pt jump is visibly too much. */
  'xs+': 6,
  sm: 8,
  'sm+': 10,
  md: 12,
  'md+': 14,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 28,
  '4xl': 32,
  '5xl': 40,
  '6xl': 48,
  '7xl': 56,
  '8xl': 72,
} as const;

/**
 * Corner radii — soft, premium.
 */
export const radius = {
  /** Micro-rounding for small surfaces — chart bars, heatmap cells, chips of
   *  a few pixels. Below this, rounding is geometric rather than stylistic:
   *  a dot or a pill sets its radius from its own height, not from here. */
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  /** Added to close a real gap: nine call sites clustered between `xl` (20) and
   *  the old 28, and were being forced apart in both directions. */
  '2xl': 24,
  '3xl': 28,
  full: 999,
} as const;

/**
 * Typography. A single system family, differentiated by weight and spacing.
 * `serif` is reserved for reflective / editorial moments (reflections, quotes).
 */
const fontFamily = {
  regular: Platform.select({ ios: 'System', default: 'sans-serif' }),
  // On the web a bare 'serif' is the browser's Times. Georgia first, so the PWA
  // on an iPhone matches the native app.
  serif: Platform.select({
    ios: 'Georgia',
    web: 'Georgia, "Times New Roman", serif',
    default: 'serif',
  }),
} as const;

/**
 * The text size of every text field. 16 is the smallest iOS Safari does not
 * zoom the page to when a field takes focus. At 15 it zoomed in and stayed
 * zoomed after the keyboard closed: the page's edges were cut off and
 * Safari's address bar sat over the tab bar.
 */
export const INPUT_FONT_SIZE = 16;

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
};

/**
 * E-ink body type is two points larger (15 → 17), and every variant scales with
 * it. The panel's grey anti-aliasing thins small strokes, and a 7.8-inch
 * planner is read propped on a desk, further away than a phone in the hand.
 */
const EINK_TYPE_SCALE = 17 / 15;

function scaleType<T extends { fontSize: number; lineHeight: number }>(style: T): T {
  return {
    ...style,
    fontSize: Math.round(style.fontSize * EINK_TYPE_SCALE),
    lineHeight: Math.round(style.lineHeight * EINK_TYPE_SCALE),
  };
}

const einkTypography: typeof typography = {
  fontFamily,
  display: scaleType(typography.display),
  title: scaleType(typography.title),
  heading: scaleType(typography.heading),
  subheading: scaleType(typography.subheading),
  body: scaleType(typography.body),
  bodyStrong: scaleType(typography.bodyStrong),
  caption: scaleType(typography.caption),
  label: scaleType(typography.label),
  serif: scaleType(typography.serif),
};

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

/** E-ink has no shadows: the panel renders a soft blur as a grey smudge. */
const noShadow: typeof shadow = { none: {}, sm: {}, md: {}, lg: {} };

/**
 * Border widths. `panel` is the line between a card and the page: a hairline
 * where a shadow and a tint already do most of that work, and a firm two points
 * on e-ink, which has neither.
 */
const borderWidth = { panel: StyleSheet.hairlineWidth };
const einkBorderWidth: typeof borderWidth = { panel: 2 };

/**
 * Motion tokens.
 *
 * Two axes: how *long* a change takes (`duration`) and how it *shapes* over
 * time (`easing`, expressed as a bezier tuple). Named by intent, not by
 * milliseconds — so a call site says "the sheet closes with `motion.exit`"
 * rather than "with 200ms cubic-bezier(0.4, 0.0, 1, 1)". Prevents drift and
 * lets a global slow-motion toggle for accessibility live in one place.
 */
export const motion = {
  duration: {
    fast: 140,
    base: 220,
    slow: 320,
    /** Screen transitions between destinations. */
    screen: 280,
    /**
     * Content settling into place — an entrance fade, a splash hand-off. Longer
     * than a transition because nothing is waiting on it.
     */
    deliberate: 420,
    /**
     * Looping or long-running motion that is never blocking: a skeleton
     * shimmer, a progress ring filling to its resting value. These were the
     * durations (750, 800) with nowhere to live on the old four-step scale, so
     * they stayed raw — the scale was missing a tier, not being ignored.
     */
    ambient: 800,
  },
  easing: {
    /** Default in/out — soft on both ends. */
    standard: [0.4, 0.0, 0.2, 1] as const,
    /** Element entering from off-screen — accelerates in. */
    enter: [0.0, 0.0, 0.2, 1] as const,
    /** Element leaving to off-screen — decelerates out. */
    exit: [0.4, 0.0, 1, 1] as const,
  },
} as const;

/**
 * Interaction tokens — small numbers that appear ad-hoc across the codebase.
 * Naming them here removes the temptation to invent a slightly different
 * opacity for the next pressable and lets us tune globally.
 */
export const interaction = {
  /**
   * Press feedback comes in two strengths, because press is a *proportional*
   * signal: dimming a 40pt icon button to 0.6 reads as a firm tap, while
   * dimming a full-width card by the same amount reads as the screen breaking.
   * Large surfaces get the gentle pair (opacity + a slight scale); small
   * controls get the plain dim.
   *
   * Previously Button, Card and IconButton each invented their own value
   * (0.88 / 0.92 / 0.6) and none of them used the token that existed to
   * prevent exactly that.
   */
  /** Small, self-contained controls — icon buttons, chips, plain pressables. */
  pressedOpacity: 0.6,
  /** Large surfaces — cards, full-width buttons, list rows. */
  pressedSurfaceOpacity: 0.9,
  /** Paired with `pressedSurfaceOpacity`; the surface settles rather than flashes. */
  pressedScale: 0.99,
  /** Opacity applied to disabled controls. */
  disabledOpacity: 0.4,
  /** Standard hitSlop used on small icon-only affordances. */
  hitSlop: 8,
} as const;

export interface Theme {
  colors: ThemeColors;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
  shadow: typeof shadow;
  motion: typeof motion;
  interaction: typeof interaction;
  borderWidth: typeof borderWidth;
  isDark: boolean;
  /** The e-ink preview: greyscale, no shadow, no motion, larger type. */
  isEink: boolean;
}

export const lightTheme: Theme = {
  colors: lightColors,
  spacing,
  radius,
  typography,
  shadow,
  motion,
  interaction,
  borderWidth,
  isDark: false,
  isEink: false,
};

export const darkTheme: Theme = {
  colors: darkColors,
  spacing,
  radius,
  typography,
  shadow,
  motion,
  interaction,
  borderWidth,
  isDark: true,
  isEink: false,
};

/**
 * The app as it would look on a 7.8-inch black-and-white e-ink planner — a
 * preview for designing the device before there is one. Chosen in Settings (or
 * with `?eink=1`) and overrides the light/dark choice: the panel has one mode.
 * Motion is switched off through the reduced-motion path, not here.
 */
export const einkTheme: Theme = {
  colors: einkColors,
  spacing,
  radius,
  typography: einkTypography,
  shadow: noShadow,
  motion,
  interaction,
  borderWidth: einkBorderWidth,
  isDark: false,
  isEink: true,
};

export type ThemeMode = 'light' | 'dark' | 'system';
