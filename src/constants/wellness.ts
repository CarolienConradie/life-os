import type { Emotion } from '@/types';

/**
 * Daily wellness check-in dimensions. Every dimension is a calm 1–10 scale with
 * gentle descriptors at each end. `inverse` marks dimensions where a higher
 * number is *less* desirable (stress), so the UI can colour them accordingly.
 */
export type WellnessDimensionId = 'mood' | 'energy' | 'focus' | 'stress' | 'sleepQuality';

export interface WellnessDimension {
  id: WellnessDimensionId;
  label: string;
  icon: string; // Ionicons name
  lowLabel: string;
  highLabel: string;
  inverse?: boolean;
}

export const WELLNESS_DIMENSIONS: WellnessDimension[] = [
  { id: 'mood', label: 'Mood', icon: 'happy-outline', lowLabel: 'Low', highLabel: 'Bright' },
  {
    id: 'energy',
    label: 'Energy',
    icon: 'flash-outline',
    lowLabel: 'Drained',
    highLabel: 'Vibrant',
  },
  { id: 'focus', label: 'Focus', icon: 'eye-outline', lowLabel: 'Scattered', highLabel: 'Sharp' },
  {
    id: 'stress',
    label: 'Stress',
    icon: 'pulse-outline',
    lowLabel: 'Calm',
    highLabel: 'Tense',
    inverse: true,
  },
  {
    id: 'sleepQuality',
    label: 'Sleep quality',
    icon: 'moon-outline',
    lowLabel: 'Restless',
    highLabel: 'Restful',
  },
];

export const WELLNESS_SCALE_MIN = 1;
export const WELLNESS_SCALE_MAX = 10;
export const WELLNESS_DEFAULT = 6;

/** A short word for a 1–10 value, used in summaries. */
export function scaleWord(value: number, inverse = false): string {
  const v = inverse ? 11 - value : value;
  if (v <= 2) return 'Very low';
  if (v <= 4) return 'Low';
  if (v <= 6) return 'Okay';
  if (v <= 8) return 'Good';
  return 'Great';
}

/**
 * The five one-tap mood choices on the Quick Mood screen.
 *
 * Raw hex by design: like the habit swatches these are categorical *data*, not
 * semantic theme roles. Lives here rather than in the screen so the palette is
 * defined once alongside the other wellness constants.
 */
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
