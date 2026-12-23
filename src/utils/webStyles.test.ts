import { Platform } from 'react-native';

import { darkColors, lightColors } from '@/constants/colors';

import { contrast } from './color';
import { applyWebStyles, WEB_CSS } from './webStyles';

describe('the web control styles', () => {
  it('hides a field’s focus ring from the mouse, not from the keyboard', () => {
    expect(WEB_CSS).toContain(':focus:not(:focus-visible) { outline: none; }');
    expect(WEB_CSS).toContain(':focus-visible { outline: 2px solid currentColor;');
    // Except inside a box that draws the ring itself.
    expect(WEB_CSS).toContain('[data-ringed] :is(input,textarea):focus-visible');
    // An !important here once hid it from everyone.
    expect(WEB_CSS).not.toContain('!important');
  });

  it('gives every kind of control a hover, a focus ring and a disabled cursor', () => {
    expect(WEB_CSS).toContain('[role="button"]');
    expect(WEB_CSS).toContain(':hover:not([aria-disabled="true"])');
    expect(WEB_CSS).toContain(':focus-visible { outline: 2px solid var(--lifeos-focus)');
    expect(WEB_CSS).toContain('cursor: not-allowed');
  });

  it.each([
    ['light', lightColors],
    ['dark', darkColors],
  ])('draws the ring at 3:1 or better in the %s theme', (_name, colors) => {
    for (const ground of [colors.background, colors.backgroundDim, colors.surface]) {
      expect(contrast(colors.accentDeep, ground)).toBeGreaterThanOrEqual(3);
    }
  });

  it('does nothing on the phone app', () => {
    expect(Platform.OS).not.toBe('web');
    expect(() => applyWebStyles(lightColors, false)).not.toThrow();
  });
});
