import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { darkColors, einkColors, lightColors, palette, type ThemeColors } from './colors';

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
  { token: 'textMuted', min: 4.5, use: 'captions, metadata, placeholders' },
  { token: 'textFaint', min: 3, use: 'icons, rules and fills, never words' },
  { token: 'controlBorder', min: 3, use: 'unticked circles and off switches' },
  { token: 'accentDeep', min: 4.5, use: 'links and emphasis' },
  { token: 'warning', min: 4.5, use: 'warning text and icons' },
  { token: 'danger', min: 4.5, use: 'error text and the danger button' },
  { token: 'success', min: 3, use: 'status icons' },
  { token: 'info', min: 3, use: 'status icons' },
];

/** Every ground a token is drawn on: the page, the dimmed page, cards, and muted cards. */
const GROUNDS = ['background', 'backgroundDim', 'surface', 'surfaceMuted'] as const;

describe.each([
  ['light', lightColors],
  ['dark', darkColors],
  ['e-ink', einkColors],
])('%s theme contrast', (_name, colors) => {
  it.each(REQUIRED)('$token clears $min:1 on every ground ($use)', ({ token, min }) => {
    const value = colors[token] as string;
    const failing = GROUNDS.filter((ground) => contrast(value, colors[ground]) < min);
    expect(failing).toEqual([]);
  });

  it.each([
    ['textMuted', 'accentSoft'],
    ['textMuted', 'dangerSoft'],
    ['textMuted', 'warningSoft'],
    ['accentDeep', 'accentSoft'],
    ['danger', 'dangerSoft'],
    ['warning', 'warningSoft'],
  ] as const)('%s reads at 4.5:1 on %s, the fill it sits on', (token, fill) => {
    expect(contrast(colors[token], colors[fill])).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the Undo label readable on the inverted toast', () => {
    expect(contrast(colors.accentSoft, colors.text)).toBeGreaterThanOrEqual(4.5);
  });
});

/**
 * The e-ink palette has two more jobs than the others. It must hold no colour
 * at all — a hue that slips in previews as something the panel cannot show —
 * and its lines must carry the structure that tint and shadow carry elsewhere,
 * so they are held to the 3:1 non-text floor rather than left decorative.
 */
describe('e-ink palette', () => {
  /** `#rrggbb` or `rgba(r, g, b, a)` as its three channels. */
  function channels(value: string): number[] {
    const rgba = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (rgba) return rgba.slice(1, 4).map(Number);
    return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
  }

  const values = Object.entries(einkColors).flatMap(([token, value]) =>
    Array.isArray(value)
      ? value.map((v, i) => [`${token}[${i}]`, v as string] as const)
      : [[token, value as string] as const],
  );

  it.each(values)('%s is a neutral grey', (_token, value) => {
    const [r, g, b] = channels(value);
    expect(g).toBe(r);
    expect(b).toBe(r);
  });

  it.each(['border', 'borderSoft'] as const)('%s clears 3:1 on both grounds', (token) => {
    expect(contrast(einkColors[token], einkColors.background)).toBeGreaterThanOrEqual(3);
    expect(contrast(einkColors[token], einkColors.surface)).toBeGreaterThanOrEqual(3);
  });

  it.each(['text', 'textSecondary', 'textMuted'] as const)(
    '%s stays readable on the soft fills that mark selected and banner panels',
    (token) => {
      for (const fill of ['backgroundDim', 'accentSoft', 'dangerSoft'] as const) {
        expect(contrast(einkColors[token], einkColors[fill])).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});

/**
 * The showcase mirrors this palette by hand.
 *
 * `showcase/` is plain static HTML with no build step, so its tokens are copied
 * rather than imported — and copies rot. Six of them had: the gallery was still
 * publishing `textMuted: #8A857B` and `textFaint: #B4AFA4`, the pre-AA values
 * the contrast block above exists to reject, presented as the design system's
 * own reference. A page that documents the palette is the worst place to read a
 * colour the palette has retired.
 *
 * This compares the two files directly. It fails on the change, not months
 * later when someone copies a colour out of the gallery.
 */
describe('the showcase mirrors the palette', () => {
  const css = readFileSync(join(__dirname, '../../showcase/styles.css'), 'utf8');

  /** `--token: #hex;` pairs from one CSS block. */
  function tokensIn(block: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [, name, hex] of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6});/gi)) {
      out[name!] = hex!.toLowerCase();
    }
    return out;
  }

  const [lightBlock, darkBlock] = css.split("[data-theme='dark']") as [string, string];

  /** CSS custom property ↔ theme token. */
  const MIRRORED: Array<[string, keyof ThemeColors]> = [
    ['bg', 'background'],
    ['bg-dim', 'backgroundDim'],
    ['surface', 'surface'],
    ['surface-muted', 'surfaceMuted'],
    ['text', 'text'],
    ['text-2', 'textSecondary'],
    ['text-muted', 'textMuted'],
    ['text-faint', 'textFaint'],
    ['border', 'border'],
    ['border-soft', 'borderSoft'],
    ['primary', 'primary'],
    ['on-primary', 'onPrimary'],
    ['accent', 'accent'],
    ['accent-deep', 'accentDeep'],
    ['accent-soft', 'accentSoft'],
    ['success', 'success'],
    ['success-soft', 'successSoft'],
    ['warning', 'warning'],
    ['warning-soft', 'warningSoft'],
    ['danger', 'danger'],
    ['danger-soft', 'dangerSoft'],
    ['info', 'info'],
    ['info-soft', 'infoSoft'],
  ];

  describe.each([
    ['light', lightBlock, lightColors],
    ['dark', darkBlock, darkColors],
  ])('%s theme', (_name, block, colors) => {
    const declared = tokensIn(block);

    it.each(MIRRORED)('--%s matches %s', (cssVar, token) => {
      expect(declared[cssVar]).toBe((colors[token] as string).toLowerCase());
    });
  });

  it('prints the same hex it paints, in every swatch label', () => {
    // Each swatch renders `background: var(--token)` beside a hand-typed hex.
    // The label is what a reader copies, so it has to be the painted colour.
    const html = readFileSync(join(__dirname, '../../showcase/components.html'), 'utf8');
    const byName = new Map(MIRRORED.map(([cssVar, token]) => [token as string, cssVar]));

    const labels = [
      ...html.matchAll(/<div class="name">(\w+)<\/div><div class="hex">(#[0-9A-F]{6})</g),
    ];
    expect(labels.length).toBeGreaterThan(0);

    for (const [, name, hex] of labels) {
      const cssVar = byName.get(name!);
      if (!cssVar) continue; // a literal swatch — the mood gradient, checked below
      expect([name, hex!.toLowerCase()]).toEqual([name, tokensIn(lightBlock)[cssVar]]);
    }
  });

  it('paints the mood gradient in its actual stops', () => {
    // Painted from literals rather than a CSS variable: the gradient is data on
    // the record, not a theme role, so it does not adapt.
    const html = readFileSync(join(__dirname, '../../showcase/components.html'), 'utf8');
    const stops = [
      ...html.matchAll(/<div class="name">mood\[(\d)\]<\/div><div class="hex">(#[0-9A-F]{6})</g),
    ];

    expect(stops.map(([, i]) => i)).toEqual(palette.mood.map((_, i) => String(i)));
    for (const [, i, hex] of stops) {
      expect(hex!.toLowerCase()).toBe(palette.mood[Number(i)]!.toLowerCase());
    }
  });
});
