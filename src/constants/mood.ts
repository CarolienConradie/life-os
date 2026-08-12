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

/**
 * How to describe a logged mood in one phrase.
 *
 * Prefers the emotions actually recorded ("tired", "anxious and tired") over the
 * 1-5 scale word. The scale can only ever say "low", which flattened five
 * distinct one-tap moods — Tired, Anxious, Frustrated, Calm, Happy — into three
 * vague words, and made two of them indistinguishable in the log.
 */
export function describeMood(checkIn: {
  mood: number;
  emotions?: string[];
  emotionLevels?: Record<string, number | undefined>;
}): string {
  const levels = checkIn.emotionLevels ?? {};
  const named = (checkIn.emotions ?? []).filter(Boolean);
  if (named.length === 0) return faceFor(checkIn.mood).label.toLowerCase();
  // Strongest first, so the headline emotion leads.
  const ranked = [...named].sort((a, b) => (levels[b] ?? 0) - (levels[a] ?? 0));
  const [first, second] = ranked;
  if (ranked.length === 1) return first!.toLowerCase();
  if (ranked.length === 2) return `${first!.toLowerCase()} and ${second!.toLowerCase()}`;
  return `${first!.toLowerCase()}, ${second!.toLowerCase()} +${ranked.length - 2}`;
}

/** The face for a mood value (rounded to the nearest 1–5, 'Okay' by default). */
export function faceFor(mood: number): MoodFace {
  return FACES.find((f) => f.mood === Math.round(mood)) ?? FACES[2]!;
}
