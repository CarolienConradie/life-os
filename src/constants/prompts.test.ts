import Ionicons from '@expo/vector-icons/Ionicons';

import { contrast } from '@/utils/color';

import { darkColors, lightColors } from './colors';
import { colorName, HABIT_COLORS, HABIT_ICONS } from './prompts';

describe('the habit palette', () => {
  it('holds 3:1 against both the light and the dark card, so a colour is always visible', () => {
    for (const c of HABIT_COLORS) {
      expect(contrast(c, lightColors.surface)).toBeGreaterThanOrEqual(3);
      expect(contrast(c, darkColors.surface)).toBeGreaterThanOrEqual(3);
    }
  });

  it('has a name for every colour, and says so when one is not a preset', () => {
    expect(new Set(HABIT_COLORS.map(colorName)).size).toBe(HABIT_COLORS.length);
    expect(colorName(HABIT_COLORS[0])).toBe('sage');
    expect(colorName('#123456')).toBe('your own, #123456');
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
