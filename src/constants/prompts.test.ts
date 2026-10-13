import Ionicons from '@expo/vector-icons/Ionicons';

import { darkColors, lightColors } from './colors';
import { HABIT_COLORS, HABIT_ICONS } from './prompts';

/** WCAG relative luminance and contrast, for a #RRGGBB colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('the habit palette', () => {
  it('holds 3:1 against both the light and the dark card, so a colour is always visible', () => {
    for (const c of HABIT_COLORS) {
      expect(contrast(c, lightColors.surface)).toBeGreaterThanOrEqual(3);
      expect(contrast(c, darkColors.surface)).toBeGreaterThanOrEqual(3);
    }
  });

  it('has no colour twice', () => {
    expect(new Set(HABIT_COLORS).size).toBe(HABIT_COLORS.length);
  });
});

describe('the quick-pick icons', () => {
  it('are all in the bundled icon set', () => {
    for (const name of HABIT_ICONS) expect(name in Ionicons.glyphMap).toBe(true);
  });
});
