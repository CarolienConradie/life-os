/**
 * LifeOS palette.
 *
 * A warm, neutral foundation with a single calm sage accent. The goal is a
 * surface that recedes and lets content breathe — paper-like backgrounds,
 * near-black ink, and restrained colour used only to signal meaning.
 */

const palette = {
  // Warm neutrals
  paper: '#F7F6F2',
  paperDim: '#F1EFEA',
  surface: '#FFFFFF',
  surfaceMuted: '#FAF9F6',

  ink: '#23211C',
  inkSoft: '#56524A',
  // `inkMuted` and `inkFaint` are the light theme's secondary and tertiary text.
  // They were #8A857B / #B4AFA4, which measured 3.39:1 and 2.02:1 against the
  // paper background — below the 4.5:1 WCAG AA needs for body text, and in
  // `inkFaint`'s case below the 3:1 floor for anything at all. Both are darkened
  // along their own warm hue so the palette keeps its character: the surface
  // still recedes, it just stays legible in bright light. See colors.test.ts,
  // which fails if either drifts back.
  inkMuted: '#747068',
  inkFaint: '#928E85',

  line: '#E7E4DD',
  lineSoft: '#EFEDE7',

  // Calm sage accent
  sage: '#7E9B8A',
  // Nudged from #5E7A6A: it carried links and emphasis at 4.35:1 on the paper
  // background, a hair under AA. Two hex points buys 4.52:1 and is invisible.
  sageDeep: '#5C7768',
  sageSoft: '#E8EFEA',

  // Charcoal — used for primary actions, premium feel
  charcoal: '#2C2A26',
  charcoalSoft: '#3C3A35',

  // Semantic
  // Nudged from #6F9A7F (2.94:1 on paper) to clear the 3:1 non-text floor.
  success: '#6D977D',
  successSoft: '#E6F0E9',
  // Darkened from #C29A3B (2.43:1 on paper) to clear the 3:1 non-text floor —
  // warning is used for status dots and icons where colour carries meaning.
  warning: '#AE8935',
  warningSoft: '#F5EDDA',
  danger: '#C26B5A',
  dangerSoft: '#F4E3DF',
  info: '#6B86A8',
  infoSoft: '#E5EBF2',

  white: '#FFFFFF',
  black: '#000000',

  // Wellness mood gradient stops (low → high)
  mood: ['#C26B5A', '#C29A3B', '#9BAE7C', '#7E9B8A', '#5E7A6A'] as const,
};

export interface ThemeColors {
  background: string;
  backgroundDim: string;
  surface: string;
  surfaceMuted: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  textFaint: string;
  border: string;
  borderSoft: string;
  primary: string;
  primaryPressed: string;
  onPrimary: string;
  accent: string;
  accentDeep: string;
  accentSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  /** Backdrop behind modals and bottom sheets. */
  scrim: string;
  mood: readonly string[];
}

export const lightColors: ThemeColors = {
  background: palette.paper,
  backgroundDim: palette.paperDim,
  surface: palette.surface,
  surfaceMuted: palette.surfaceMuted,
  text: palette.ink,
  textSecondary: palette.inkSoft,
  textMuted: palette.inkMuted,
  textFaint: palette.inkFaint,
  border: palette.line,
  borderSoft: palette.lineSoft,
  primary: palette.charcoal,
  primaryPressed: palette.charcoalSoft,
  onPrimary: palette.white,
  accent: palette.sage,
  accentDeep: palette.sageDeep,
  accentSoft: palette.sageSoft,
  success: palette.success,
  successSoft: palette.successSoft,
  warning: palette.warning,
  warningSoft: palette.warningSoft,
  danger: palette.danger,
  dangerSoft: palette.dangerSoft,
  info: palette.info,
  infoSoft: palette.infoSoft,
  scrim: 'rgba(20, 18, 15, 0.35)',
  mood: palette.mood,
};

export const darkColors: ThemeColors = {
  background: '#1A1916',
  backgroundDim: '#222019',
  surface: '#26241F',
  surfaceMuted: '#2D2B25',
  text: '#F2F0EA',
  textSecondary: '#C7C3B9',
  textMuted: '#938E83',
  // Lifted from #6A655C: 2.68:1 against the dark surface, below the 3:1 floor.
  // The dark theme's tertiary text was the one place it failed as badly as light.
  textFaint: '#726D63',
  border: '#34322B',
  borderSoft: '#2C2A24',
  primary: '#F2F0EA',
  primaryPressed: '#DAD7CE',
  onPrimary: '#1A1916',
  accent: '#8FAE9C',
  accentDeep: '#A9C2B3',
  accentSoft: '#2A332E',
  success: '#7FA98C',
  successSoft: '#26332B',
  warning: '#D2AC55',
  warningSoft: '#34301F',
  danger: '#D08171',
  dangerSoft: '#352723',
  info: '#86A0BF',
  infoSoft: '#222B33',
  // Heavier on dark: the light scrim is nearly invisible against a dark surface.
  scrim: 'rgba(0, 0, 0, 0.55)',
  mood: palette.mood,
};

export { palette };
