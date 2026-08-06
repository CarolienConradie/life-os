/**
 * Mood scale shared by every surface that renders a mood — the quick mood
 * logger, the dashboard, analytics, and History. Single source of truth so the
 * emoji, label, and 1–5 scale never drift between screens.
 */

export interface MoodFace {
  mood: number;
  glyph: string;
  label: string;
}

export const FACES: MoodFace[] = [
  { mood: 1, glyph: '😞', label: 'Rough' },
  { mood: 2, glyph: '🙁', label: 'Low' },
  { mood: 3, glyph: '😐', label: 'Okay' },
  { mood: 4, glyph: '🙂', label: 'Good' },
  { mood: 5, glyph: '😄', label: 'Great' },
];

/** label lookup keyed by the raw 1–5 mood value. */
export const MOOD_LABELS: Record<number, string> = FACES.reduce(
  (acc, f) => {
    acc[f.mood] = f.label;
    return acc;
  },
  {} as Record<number, string>,
);

/** The face for a mood value (rounded to the nearest 1–5, 'Okay' by default). */
export function faceFor(mood: number): MoodFace {
  return FACES.find((f) => f.mood === Math.round(mood)) ?? FACES[2]!;
}
