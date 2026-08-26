/**
 * Maps your own habits and routine steps onto research constructs.
 *
 * The target dataset wants `exercise`, `meditation`, `breathwork` and
 * `social_activity`, but LifeOS has no first-class idea of any of them — they
 * exist only as habits, routine steps and tasks you named yourself. Rather than
 * add a column and a picker to every habit (a schema change, plus a UI decision
 * on day one of baseline), the mapping lives here: explicit, auditable, and
 * revisable without a migration.
 *
 * **This file is data, not logic.** Edit it as your habits change. If the
 * mapping stabilises, a `habits.research_tag` column is the natural next step —
 * but not before there is evidence it needs one.
 *
 * Matching is by lowercased substring against the habit or step name, so
 * "Morning meditation" and "meditate 10m" both match `meditation`. Substring
 * matching is deliberately loose: a false positive is visible in the export and
 * fixable here, whereas a missed match silently reads as "didn't do it".
 */

export type ResearchConstruct = 'exercise' | 'meditation' | 'breathwork' | 'social';

/** Lowercased substrings that identify each construct. */
export const RESEARCH_TAG_PATTERNS: Record<ResearchConstruct, string[]> = {
  exercise: [
    'exercise',
    'workout',
    'work out',
    'gym',
    'run',
    'walk',
    'yoga',
    'pilates',
    'swim',
    'cycle',
    'cycling',
    'strength',
    'stretch',
    'movement',
  ],
  meditation: ['meditat', 'mindful', 'sit ', 'stillness'],
  breathwork: ['breath', 'breathwork', 'pranayama'],
  social: ['call ', 'friend', 'family', 'social', 'coffee with', 'dinner with', 'connect'],
};

export const RESEARCH_CONSTRUCTS = Object.keys(RESEARCH_TAG_PATTERNS) as ResearchConstruct[];

/**
 * Which constructs a named activity maps to. An activity can serve more than
 * one ("walk with Mum" is exercise and social), so this returns a list.
 */
export function constructsFor(name: string): ResearchConstruct[] {
  const hay = ` ${name.toLowerCase()} `;
  return RESEARCH_CONSTRUCTS.filter((c) =>
    RESEARCH_TAG_PATTERNS[c].some((pattern) => hay.includes(pattern)),
  );
}
