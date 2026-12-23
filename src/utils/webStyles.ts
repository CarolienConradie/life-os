import { Platform } from 'react-native';

import type { ThemeColors } from '@/constants/colors';

const CONTROLS =
  '[role="button"],[role="link"],[role="tab"],[role="checkbox"],[role="radio"],[role="switch"],button,a';

/** `:is(…)`, so one rule covers every control and stays easy to override. */
const control = `:is(${CONTROLS})`;

/**
 * What inline styles cannot say on the web: hover, keyboard focus and the
 * cursor over a disabled control. One wash works on any fill in either theme,
 * and it is a background image, so it never replaces a control's own colour.
 *
 * A field shows its ring to the keyboard only. One drawn as a box round its
 * input rings the box (src/components/ringed.ts), so the input inside has none.
 */
export const WEB_CSS = `
@media (hover: hover) {
  ${control}:hover:not([aria-disabled="true"]),
  [data-row]:hover:not(:has(${control}:hover)) {
    background-image: linear-gradient(var(--lifeos-hover), var(--lifeos-hover));
  }
}
${control}:focus-visible { outline: 2px solid var(--lifeos-focus); outline-offset: 2px; }
[data-row] > ${control}:focus-visible { outline-offset: -2px; border-radius: 12px; }
${control}[aria-disabled="true"] { cursor: not-allowed; }
:is(input,textarea,[contenteditable]):focus:not(:focus-visible) { outline: none; }
:is(input,textarea,[contenteditable]):focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
[data-ringed] :is(input,textarea):focus-visible { outline: none; }
input, textarea { -webkit-tap-highlight-color: transparent; }
`;

const STYLE_ID = 'lifeos-controls';

/** Adds the rules once, and points them at the theme's colours. */
export function applyWebStyles(colors: ThemeColors, isDark: boolean) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = WEB_CSS;
    document.head.appendChild(style);
  }
  const root = document.documentElement.style;
  root.setProperty('--lifeos-focus', colors.accentDeep);
  root.setProperty('--lifeos-hover', isDark ? 'rgba(242,240,234,0.07)' : 'rgba(35,33,28,0.045)');
}
