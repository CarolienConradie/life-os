/**
 * Habit colour and icon presets. Kept here so the creative voice of the app
 * lives in one editable place.
 */

/**
 * The categorical swatch palette users pick from for habits and custom
 * categories. Deliberately raw hex: these are *data* (a fixed set of choices
 * persisted on the record), not semantic theme roles: a user's chosen habit
 * colour must not shift when the theme changes.
 *
 * Sixteen mid-tones, each checked to hold at least 3:1 against both the light
 * and the dark card surface (`prompts.test.ts`): a habit's colour draws its
 * icon and its ring, and a pale yellow that vanished on white, or a navy that
 * vanished on the dark card, would be a colour you could not see. Anything
 * else can be typed as a hex value in the composer.
 */
export const HABIT_COLORS = [
  '#7E9B8A',
  '#6B86A8',
  '#AE8935',
  '#B5836A',
  '#8A7CA8',
  '#5E9A8E',
  '#9B6B8A',
  '#6A8AB5',
  '#7A8A9B',
  '#5E7A6A',
  '#4F8FA3',
  '#6670A8',
  '#A3577D',
  '#B86B78',
  '#B8664A',
  '#8A8F4E',
] as const;

/** What each preset is called, for anyone who hears the picker instead of seeing it. */
const COLOR_NAMES: Record<(typeof HABIT_COLORS)[number], string> = {
  '#7E9B8A': 'sage',
  '#6B86A8': 'slate blue',
  '#AE8935': 'amber',
  '#B5836A': 'clay',
  '#8A7CA8': 'violet',
  '#5E9A8E': 'teal',
  '#9B6B8A': 'plum',
  '#6A8AB5': 'steel blue',
  '#7A8A9B': 'stone',
  '#5E7A6A': 'moss',
  '#4F8FA3': 'ocean',
  '#6670A8': 'indigo',
  '#A3577D': 'berry',
  '#B86B78': 'rose',
  '#B8664A': 'terracotta',
  '#8A8F4E': 'olive',
};

/** The preset's name, or the hex code of a colour someone typed. */
export function colorName(hex: string): string {
  return COLOR_NAMES[hex as keyof typeof COLOR_NAMES] ?? `your own, ${hex}`;
}

/**
 * The quick picks. Any other icon in the bundled set is a search away
 * (`HabitIconPicker`), and any emoji is one keyboard away.
 */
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
  'bed-outline',
  'nutrition-outline',
  'fitness-outline',
  'medkit-outline',
  'flower-outline',
  'brush-outline',
  'code-slash-outline',
  'language-outline',
  'people-outline',
  'call-outline',
  'cash-outline',
  'paw-outline',
];
