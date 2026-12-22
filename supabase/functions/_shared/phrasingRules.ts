/**
 * The rules a plain-language paragraph must satisfy, shared by the app and the
 * `phrase-findings` Edge Function.
 *
 * Dependency-free on purpose: the app imports this from TypeScript under Metro
 * and Jest, the function imports it under Deno. One copy means the instruction
 * the model is given and the check its answer must pass cannot drift apart
 * across two deploy cadences — the function no longer takes the instruction
 * from the request, and it runs the same verifier the app does.
 *
 * Why the paragraph is verified rather than trusted, and what the check cannot
 * catch, is set out in `src/utils/analytics/phrasing.ts` and
 * `docs/ANALYTICS-PLAN.md` §3a.
 */

/** A finished sentence handed to the model, with its supporting line. */
export interface PhrasingSource {
  statement: string;
  detail?: string;
}

/**
 * Words and phrases that cannot appear in a rewrite.
 *
 * Curated rather than exhaustive, and chosen to avoid false positives on
 * ordinary reporting vocabulary: "start" is barred only in "start doing", since
 * "starts at 07:00" is the very thing being reported. Each entry is matched
 * whole-word, case-insensitively.
 */
/**
 * Exported so the app's own hand-written copy can be held to it too — the gap
 * sentences under an unmet evidence gate are written by a person rather than a
 * model, which is exactly the case where nobody is checking. See
 * `utils/analytics/gapWording.test.ts`.
 */
export const BANNED: Record<'recommendation' | 'verdict' | 'causal', string[]> = {
  /** Rule 3 — recommendation, nudge or target. */
  recommendation: [
    'you should',
    'you could try',
    'you might want',
    'try to',
    'aim for',
    'aim to',
    'consider',
    'recommend',
    'suggests you',
    'why not',
    'make sure',
    'be sure to',
    'start doing',
    'stop doing',
    'keep it up',
    'keep going',
    'worth trying',
    'target',
    'goal of',
    'ought to',
    'need to',
    'needs to',
  ],
  /** Rule 1 — verdict rather than observation. */
  verdict: [
    'good',
    'bad',
    'great',
    'poor',
    'excellent',
    'impressive',
    'disappointing',
    'struggling',
    'failing',
    'well done',
    'room for improvement',
    'needs work',
    'on track',
    'off track',
    'healthy',
    'unhealthy',
    'better',
    'worse',
    'best',
    'worst',
    'improve',
    'improving',
    'declining',
    'slipping',
  ],
  /** Rule 4 — causal verb, or a two-variable relationship by any other name. */
  causal: [
    'because',
    'causes',
    'caused by',
    'leads to',
    'led to',
    'drives',
    'driven by',
    'due to',
    'thanks to',
    'results in',
    'explains',
    'explained by',
    'correlates',
    'correlated',
    'correlation',
    'predicts',
    'linked to',
    'associated with',
    'suggests that',
    'which is why',
  ],
};

type BannedRule = 'recommendation' | 'verdict' | 'causal';

export type PhrasingRejection =
  | { reason: 'empty' }
  | { reason: 'invented-number'; found: string }
  | { reason: 'banned-phrase'; rule: BannedRule; found: string }
  | { reason: 'too-long'; ratio: number };

export interface PhrasingVerdict {
  ok: boolean;
  /** The paragraph, when it passed. Null otherwise — never a repaired version. */
  text: string | null;
  rejection?: PhrasingRejection;
}

/** How much longer than its source a summary may be before it has stopped
 *  summarising. Generous — joining sentences costs words — but finite. */
const MAX_LENGTH_RATIO = 1.5;

/**
 * Every numeric token in a string: whole numbers, decimals, percentages and
 * clock times alike.
 *
 * Clock times are split into their parts on purpose. "07:00" yields 7 and 0,
 * which means a rewrite saying "7am" still passes while one saying "08:00"
 * does not — the check is about whether a figure was invented, not about
 * whether it kept its punctuation.
 */
function numbersIn(text: string): string[] {
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n)));
}

/**
 * Decide whether a generated paragraph may be shown.
 *
 * Returns the text only when every check passes. There is no partial credit and
 * no cleaning up: the deterministic sentences are always available, so the safe
 * failure is to show those instead.
 */
export function verifyPhrasing(sources: PhrasingSource[], candidate: string): PhrasingVerdict {
  const text = candidate.trim();
  if (!text) return { ok: false, text: null, rejection: { reason: 'empty' } };

  const sourceText = sources.map((s) => `${s.statement} ${s.detail ?? ''}`).join(' ');

  // 1. No figure that was not already on screen.
  const known = new Set(numbersIn(sourceText));
  for (const n of numbersIn(text)) {
    if (!known.has(n)) {
      return { ok: false, text: null, rejection: { reason: 'invented-number', found: n } };
    }
  }

  // 2–3. No recommending, grading or explaining.
  const haystack = text.toLowerCase();
  for (const [rule, phrases] of Object.entries(BANNED) as [BannedRule, string[]][]) {
    for (const phrase of phrases) {
      // Word boundaries, so "targeting" trips on "target" but "starting" does
      // not trip on "start doing".
      const pattern = new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (pattern.test(haystack)) {
        return {
          ok: false,
          text: null,
          rejection: { reason: 'banned-phrase', rule, found: phrase },
        };
      }
    }
  }

  // 4. Still a summary.
  const ratio = text.length / Math.max(1, sourceText.length);
  if (ratio > MAX_LENGTH_RATIO) {
    return { ok: false, text: null, rejection: { reason: 'too-long', ratio } };
  }

  return { ok: true, text };
}

/**
 * The instruction sent with the sentences.
 *
 * Written as a set of refusals rather than a persona. The model is not being
 * asked to be a coach, an analyst or a friend — three things it will happily
 * be, all of which break a rule — but to join sentences it did not write and
 * has no way to check.
 *
 * It is a prompt, so it is a request, not a guarantee. `verifyPhrasing` is the
 * guarantee.
 */
export const PHRASING_INSTRUCTION = [
  'You rewrite statistics into plain, calm English. You are not an analyst, a coach or a cheerleader.',
  '',
  'You will be given sentences that a personal tracking app has already computed and verified.',
  'Join them into ONE short paragraph, three sentences at most, that a person can read at a glance.',
  '',
  'Rules, all of which are absolute:',
  '- Use ONLY the figures given. Never introduce a number, a percentage or a time that is not in the input. Never round one.',
  '- Never recommend, suggest, encourage, congratulate or judge. No "should", no "try", no "good", no "well done".',
  '- Never explain one thing by another. No "because", no "due to", no "linked to". You have not been shown enough to know.',
  '- Never mention anything not in the input. If the input is thin, the paragraph is short.',
  '- Plain sentences. No headings, no bullet points, no markdown, no dashes between clauses, no preamble like "Here is".',
  '',
  'Return the paragraph and nothing else.',
].join('\n');
