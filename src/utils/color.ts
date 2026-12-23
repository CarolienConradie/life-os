import { palette } from '@/constants/colors';

/** WCAG 2.x relative luminance of a `#rrggbb` colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two `#rrggbb` colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * What to write on a filled colour. `preferred` when it reads there, else white
 * or black, whichever reads better: lists and habits carry any colour
 * someone picks. Pure black, because nothing lighter reaches 4.5 on a mid grey. Icons only need `min` 3.
 */
export function readableOn(fill: string, preferred: string, min = 4.5): string {
  if (!HEX.test(fill) || !HEX.test(preferred)) return preferred;
  if (contrast(preferred, fill) >= min) return preferred;
  return contrast(palette.white, fill) >= contrast(palette.black, fill)
    ? palette.white
    : palette.black;
}
