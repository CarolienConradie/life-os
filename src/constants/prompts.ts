/**
 * Reflection prompts and habit colour/icon presets. Kept here so the creative
 * voice of the app lives in one editable place.
 */

export const REFLECTION_PROMPTS = [
  'What gave you energy today?',
  'What is one thing you’re grateful for right now?',
  'Where did you feel most present?',
  'What did today teach you?',
  'What would make tomorrow feel lighter?',
  'What did you let go of today?',
  'When did you feel most like yourself?',
  'What small thing went well?',
] as const;

/** Deterministic prompt for a given date so it’s stable across a day. */
export function promptForDate(date: string): string {
  const seed = [...date].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return REFLECTION_PROMPTS[seed % REFLECTION_PROMPTS.length]!;
}

/**
 * The categorical swatch palette users pick from for habits and custom
 * categories. Deliberately raw hex: these are *data* (a fixed set of choices
 * persisted on the record), not semantic theme roles — a user's chosen habit
 * colour must not shift when the theme changes.
 *
 * The first six are the habit set; `SWATCH_COLORS` extends it for custom
 * categories, which need a few more. Defined once here — `AddCategorySheet`
 * previously re-declared the same six inline.
 */
export const HABIT_COLORS = [
  '#7E9B8A', // sage
  '#6B86A8', // slate blue
  '#C29A3B', // amber
  '#B5836A', // clay
  '#8A7CA8', // muted violet
  '#5E9A8E', // teal
] as const;

export const SWATCH_COLORS = [
  ...HABIT_COLORS,
  '#9B6B8A', // plum
  '#6A8AB5', // steel
  '#7A8A9B', // stone
  '#5E7A6A', // moss
] as const;

export const HABIT_ICONS: string[] = [
  'water-outline',
  'walk-outline',
  'book-outline',
  'barbell-outline',
  'leaf-outline',
  'moon-outline',
  'sunny-outline',
  'heart-outline',
  'musical-notes-outline',
  'pencil-outline',
  'bicycle-outline',
  'cafe-outline',
];
