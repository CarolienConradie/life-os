import { darkColors, lightColors, palette } from '@/constants/colors';
import { HABIT_CATEGORIES } from '@/constants/habits';
import { HABIT_COLORS } from '@/constants/prompts';
import { ROUTINE_TYPES } from '@/constants/routines';
import { TASK_CATEGORIES } from '@/constants/tasks';

import { contrast, readableOn } from './color';

describe('readableOn', () => {
  it('keeps the preferred colour where it reads', () => {
    expect(readableOn(palette.charcoal, palette.white)).toBe(palette.white);
  });

  it('swaps white for black on a light fill', () => {
    expect(readableOn(palette.sage, palette.white)).toBe(palette.black);
  });

  it('lets an icon stay white at 3:1', () => {
    expect(readableOn(palette.sage, palette.white, 3)).toBe(palette.white);
  });

  // A mid-tone is the worst case: black is what lets every one clear 4.5.
  it.each([...Array(256).keys()])('reads on grey level %i', (v) => {
    const grey = `#${v.toString(16).padStart(2, '0').repeat(3)}`;
    expect(contrast(readableOn(grey, palette.white), grey)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['light', lightColors.onPrimary],
    ['dark', darkColors.onPrimary],
  ])('reads on every colour the app offers in the %s theme', (_name, onPrimary) => {
    const fills = [
      ...HABIT_COLORS,
      ...[...HABIT_CATEGORIES, ...ROUTINE_TYPES, ...TASK_CATEGORIES].map((c) => c.color),
    ];
    const failing = fills.filter((fill) => contrast(readableOn(fill, onPrimary), fill) < 4.5);
    expect(failing).toEqual([]);
  });

  it('leaves a colour it cannot measure alone', () => {
    expect(readableOn('rgba(0, 0, 0, 0.2)', palette.white)).toBe(palette.white);
  });
});
