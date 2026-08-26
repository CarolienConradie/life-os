import { darkColors, lightColors, type ThemeColors } from './colors';

/**
 * Contrast guard for the text ramp.
 *
 * The light theme's secondary text drifted pale enough to be unreadable in
 * bright light (`textMuted` measured 3.39:1 against the paper background, where
 * WCAG AA asks 4.5:1 for body text). Palettes drift by a hex digit at a time and
 * nobody notices, so the floor lives here rather than in review.
 *
 * Ratios are checked against *both* grounds a token can land on — `background`
 * (paper) and `surface` (cards) — because the paper ground is always the
 * stricter of the two in the light theme and is easy to forget.
 */

/** WCAG 2.1 relative luminance. */
function luminance(hex: string): number {
  const channels = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const [r, g, b] = channels as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/**
 * `4.5` is AA for body text; `3` is AA for large text and for non-text elements
 * that carry meaning (status dots, icons). Tokens are held to the level that
 * matches how they are actually used in the app.
 */
const REQUIRED: Array<{ token: keyof ThemeColors; min: number; use: string }> = [
  { token: 'text', min: 4.5, use: 'body' },
  { token: 'textSecondary', min: 4.5, use: 'body' },
  { token: 'textMuted', min: 4.5, use: 'captions and metadata — body text' },
  { token: 'textFaint', min: 3, use: 'decorative only' },
  { token: 'accentDeep', min: 4.5, use: 'links and emphasis' },
  { token: 'warning', min: 3, use: 'status icons' },
  { token: 'danger', min: 3, use: 'status icons' },
  { token: 'success', min: 3, use: 'status icons' },
  { token: 'info', min: 3, use: 'status icons' },
];

describe.each([
  ['light', lightColors],
  ['dark', darkColors],
])('%s theme contrast', (_name, colors) => {
  it.each(REQUIRED)('$token clears $min:1 on both grounds ($use)', ({ token, min }) => {
    const value = colors[token] as string;
    expect(contrast(value, colors.background)).toBeGreaterThanOrEqual(min);
    expect(contrast(value, colors.surface)).toBeGreaterThanOrEqual(min);
  });
});
