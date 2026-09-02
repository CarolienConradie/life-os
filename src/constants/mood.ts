/**
 * Mood scale shared by every surface that renders a mood.
 *
 * Mood is answered on **1–10**, the same scale as the morning and evening
 * rituals (migration 0041), so the one question asked at every point of the day
 * is comparable across the day. Check-ins written before that migration are on
 * a 1–5 scale and carry `moodScale: 5`; every helper here takes the scale as an
 * argument rather than assuming one.
 *
 * The five faces remain, as *labels* for ranges of the scale. An emoji is a
 * description, not a measurement — mapping a 1–10 value onto one of five faces
 * for display loses nothing, whereas storing that mapping would.
 */

import type { Emotion } from '@/types';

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

/** The scale mood is answered on now. Legacy rows carry 5. */
export const MOOD_SCALE_MAX = 10;

/** The scale the quick check-in used before it moved onto the ritual's. Rows
 *  written then have no `mood_scale` column value of their own, so a missing
 *  scale means this one — never the current one. */
export const LEGACY_MOOD_SCALE = 5;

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
  moodScale?: number;
  emotions?: string[];
  emotionLevels?: Record<string, number | undefined>;
}): string {
  const levels = checkIn.emotionLevels ?? {};
  const named = (checkIn.emotions ?? []).filter(Boolean);
  if (named.length === 0) return faceFor(checkIn.mood, checkIn.moodScale).label.toLowerCase();
  // Strongest first, so the headline emotion leads.
  const ranked = [...named].sort((a, b) => (levels[b] ?? 0) - (levels[a] ?? 0));
  const [first, second] = ranked;
  if (ranked.length === 1) return first!.toLowerCase();
  if (ranked.length === 2) return `${first!.toLowerCase()} and ${second!.toLowerCase()}`;
  return `${first!.toLowerCase()}, ${second!.toLowerCase()} +${ranked.length - 2}`;
}

/**
 * The face for a mood value, resolved against the scale it was answered on.
 *
 * Display only. A 1–10 answer maps onto one of five faces, which is lossy — but
 * it is lossy in the label, not in the stored number, and the number is what
 * analysis reads. `scale` defaults to 5 so a caller that has not been taught
 * about scales keeps its old behaviour rather than silently misreading legacy
 * rows as ten-point ones.
 */
export function faceFor(mood: number, scale: number = 5): MoodFace {
  const faces = FACES.length;
  // Map [1, scale] onto [1, 5] by proportion, so the extremes land on the
  // extreme faces on either scale.
  const fraction = scale <= 1 ? 1 : (mood - 1) / (scale - 1);
  const index = Math.min(faces - 1, Math.max(0, Math.round(fraction * (faces - 1))));
  return FACES[index]!;
}

// ── The mood check-in's own vocabulary ───────────────────────────────────────
//
// These lived in `constants/wellness.ts` until the wellness module was removed.
// They were never part of it: the daily wellness check-in was a 1-10 scale
// across five dimensions, and these are the emotion palette and the five
// one-tap cards the Quick Mood screen offers. Sharing a file with a retired
// feature is what made them look retired too.

/** The palette of emotions offered in the mood check-in, each pickable with a
 *  1–5 intensity. Ordered pleasant → difficult. */
export const EMOTIONS: { id: Emotion; label: string }[] = [
  { id: 'happy', label: 'Happy' },
  { id: 'calm', label: 'Calm' },
  { id: 'grateful', label: 'Grateful' },
  { id: 'hopeful', label: 'Hopeful' },
  { id: 'energised', label: 'Energised' },
  { id: 'focused', label: 'Focused' },
  { id: 'anxious', label: 'Anxious' },
  { id: 'frustrated', label: 'Frustrated' },
  { id: 'sad', label: 'Sad' },
  { id: 'tired', label: 'Tired' },
  { id: 'overwhelmed', label: 'Overwhelmed' },
  { id: 'restless', label: 'Restless' },
];

/**
 * The five one-tap mood cards.
 *
 * `emotion` is the card's identity; `mood` is only its position on the 1-5
 * scale and is deliberately NOT unique (Tired and Anxious are both a 2 — they
 * are equally "low", they are not the same feeling). Selection and storage must
 * key on `emotion`: keying on `mood` made tapping Tired light up Anxious too,
 * and saving only the number meant History could only ever say "Feeling low".
 */
export const QUICK_MOODS = [
  { mood: 5, emotion: 'happy', glyph: '😊', label: 'Happy', color: '#7E9B8A' },
  { mood: 2, emotion: 'tired', glyph: '😴', label: 'Tired', color: '#8A857B' },
  { mood: 1, emotion: 'frustrated', glyph: '😡', label: 'Frustrated', color: '#C26B5A' },
  { mood: 2, emotion: 'anxious', glyph: '😰', label: 'Anxious', color: '#C29A3B' },
  { mood: 4, emotion: 'calm', glyph: '😌', label: 'Calm', color: '#6B86A8' },
] as const satisfies readonly {
  mood: number;
  emotion: Emotion;
  glyph: string;
  label: string;
  color: string;
}[];
