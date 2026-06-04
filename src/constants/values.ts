/**
 * Core values — the top of the life-design hierarchy. Goals ladder up to these,
 * and the daily affirmation can be drawn from them.
 *
 * The affirmations here are *values-affirmations* (affirming what you care
 * about), not trait self-statements like "I am capable." This is deliberate:
 * self-affirmation theory (Cohen & Sherman) supports values-based affirmation,
 * whereas repeating positive trait statements can backfire for people with low
 * self-esteem (Wood, Perunovic & Lee, 2009).
 */

export interface CoreValueMeta {
  name: string;
  affirmation: string;
}

export const CORE_VALUES: CoreValueMeta[] = [
  { name: 'Health', affirmation: 'I honour my body and my energy.' },
  { name: 'Growth', affirmation: 'I am always becoming.' },
  { name: 'Family', affirmation: 'I show up for the people I love.' },
  { name: 'Connection', affirmation: 'I nurture the bonds that matter.' },
  { name: 'Freedom', affirmation: 'I build a life on my own terms.' },
  { name: 'Creativity', affirmation: 'I make space to create.' },
  { name: 'Discipline', affirmation: 'I take small, consistent action.' },
  { name: 'Calm', affirmation: 'I move through my day with ease.' },
  { name: 'Courage', affirmation: 'I do the brave thing.' },
  { name: 'Authenticity', affirmation: 'I live true to myself.' },
  { name: 'Curiosity', affirmation: 'I stay open and curious.' },
  { name: 'Balance', affirmation: 'I hold work and rest with care.' },
  { name: 'Impact', affirmation: 'My work matters to others.' },
  { name: 'Service', affirmation: 'I give more than I take.' },
  { name: 'Adventure', affirmation: 'I say yes to new experiences.' },
  { name: 'Security', affirmation: 'I build steady foundations.' },
  { name: 'Gratitude', affirmation: 'I notice what is good.' },
  { name: 'Presence', affirmation: 'I am here, now.' },
  { name: 'Integrity', affirmation: 'My actions match my word.' },
  { name: 'Learning', affirmation: 'I grow a little every day.' },
  { name: 'Kindness', affirmation: 'I lead with kindness.' },
  { name: 'Purpose', affirmation: 'I live with intention.' },
];

const BY_NAME = new Map(CORE_VALUES.map((v) => [v.name.toLowerCase(), v]));

/** An evidence-safe affirmation for a value, with a graceful fallback. */
export function valueAffirmation(name: string): string {
  return BY_NAME.get(name.trim().toLowerCase())?.affirmation ?? `${name.trim()} guides how I live.`;
}

export const VISION_PROMPT = 'In a sentence, describe the life you’re building toward.';
export const VALUES_PROMPT = 'Choose the values you want to live by.';
export const VALUES_RECOMMENDED = 5;
