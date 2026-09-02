/**
 * Content and helpers for the Morning Mindset ritual — gratitude, affirmations,
 * and a daily intention. The voice here is calm and grounding by design.
 */
import type { IntentionLived } from '@/types';

export type { IntentionLived };

export const GRATITUDE_PROMPT = 'Write 3 things you are grateful for today';
export const GRATITUDE_EXAMPLES = ['my health', 'my family', 'a new opportunity'];
export const GRATITUDE_SLOTS = 3;

export const DEFAULT_AFFIRMATIONS: string[] = [
  'I am capable of building the life I want.',
  'I take small consistent actions every day.',
  'I am focused, calm, and intentional.',
  'I trust the process of growth.',
];

export const INTENTION_PROMPT = 'What kind of person do you want to be today?';
export const INTENTION_SUGGESTIONS = [
  'disciplined',
  'calm',
  'productive',
  'kind',
  'focused',
  'present',
  'patient',
  'grateful',
];

/**
 * The full affirmation pool a user sees: their favourites and custom lines,
 * merged with the defaults, de-duplicated and order-preserved (favourites first).
 */
export function affirmationPool(custom: string[] = [], favorites: string[] = []): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  // Favourites first, then defaults, then their customs. There used to be a
  // values-derived tier between the first two; it drew on the Values module,
  // which had no way to record a value in the shipped app, so it was an
  // always-empty list threaded through three call sites.
  for (const list of [favorites, DEFAULT_AFFIRMATIONS, custom]) {
    for (const text of list) {
      const t = text.trim();
      if (t && !seen.has(t)) {
        seen.add(t);
        out.push(t);
      }
    }
  }
  return out;
}

/**
 * A stable "affirmation of the day" — drawn from favourites if the user has any,
 * otherwise the defaults. Deterministic per date so it doesn't flicker.
 */
export function affirmationOfTheDay(
  date: string,
  _custom: string[] = [],
  favorites: string[] = [],
): string {
  // Prefer favourites, then defaults. (A values-derived tier sat between them
  // until the Values module was removed — see `affirmationPool`.)
  const pool = favorites.length > 0 ? favorites : DEFAULT_AFFIRMATIONS;
  const seed = [...date].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return pool[seed % pool.length] ?? DEFAULT_AFFIRMATIONS[0]!;
}

// ── Reflection: "did you live your intention?" ───────────────────────────────
export const INTENTION_LIVED_OPTIONS: {
  id: IntentionLived;
  label: string;
  icon: string;
  score: number;
}[] = [
  { id: 'yes', label: 'Yes', icon: 'checkmark-circle-outline', score: 1 },
  { id: 'partly', label: 'Somewhat', icon: 'remove-circle-outline', score: 0.5 },
  { id: 'no', label: 'Not really', icon: 'ellipse-outline', score: 0 },
];

export function intentionScore(value: IntentionLived | null | undefined): number | null {
  if (value == null) return null;
  return INTENTION_LIVED_OPTIONS.find((o) => o.id === value)?.score ?? null;
}

// ── Theme extraction helpers ─────────────────────────────────────────────────
export const GRATITUDE_STOPWORDS = new Set([
  'my',
  'the',
  'a',
  'an',
  'of',
  'for',
  'to',
  'and',
  'is',
  'i',
  'am',
  'that',
  'this',
  'with',
  'in',
  'on',
  'it',
  'today',
  'grateful',
  'have',
  'had',
  'being',
  'able',
  'was',
  'were',
  'our',
  'we',
  'me',
  'myself',
  'so',
  'just',
  'really',
  'about',
  'all',
  'be',
  'at',
  'as',
  'are',
  'get',
  'got',
  'has',
  'how',
  'new',
  'some',
  'from',
]);

/**
 * Keyword buckets for affirmation themes — used to surface insights like
 * "You often use affirmations related to discipline and focus."
 */
export const AFFIRMATION_CATEGORIES: { id: string; label: string; keywords: string[] }[] = [
  {
    id: 'discipline',
    label: 'discipline',
    keywords: [
      'discipline',
      'consistent',
      'consistency',
      'action',
      'commit',
      'show up',
      'every day',
      'small',
    ],
  },
  {
    id: 'focus',
    label: 'focus',
    keywords: ['focus', 'intentional', 'clear', 'present', 'attention'],
  },
  {
    id: 'calm',
    label: 'calm',
    keywords: ['calm', 'peace', 'breathe', 'ease', 'gentle', 'patient', 'patience', 'still'],
  },
  {
    id: 'growth',
    label: 'growth',
    keywords: ['growth', 'grow', 'learn', 'better', 'progress', 'process', 'build'],
  },
  {
    id: 'confidence',
    label: 'confidence',
    keywords: ['capable', 'strong', 'confident', 'worthy', 'enough', 'can ', 'deserve', 'powerful'],
  },
  {
    id: 'gratitude',
    label: 'gratitude',
    keywords: ['grateful', 'gratitude', 'thankful', 'appreciate', 'abundance', 'blessed'],
  },
];

export function categorizeAffirmation(text: string): string[] {
  const lower = ` ${text.toLowerCase()} `;
  return AFFIRMATION_CATEGORIES.filter((cat) => cat.keywords.some((k) => lower.includes(k))).map(
    (c) => c.id,
  );
}

export function affirmationCategoryLabel(id: string): string {
  return AFFIRMATION_CATEGORIES.find((c) => c.id === id)?.label ?? id;
}
