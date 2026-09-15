import type { Finding } from './gate';

/**
 * Turning gated findings into one paragraph of plain language — and the rules
 * that decide whether the paragraph is allowed on screen.
 *
 * ── What a language model is and is not allowed to do here ──────────────────
 *
 * It is allowed to *phrase*. It is handed statements the app has already
 * computed and already gated, and asked to join them into something readable.
 *
 * It is not allowed to decide what is true. It never sees a check-in, a task, a
 * routine, a date or a raw number — only the finished sentences, which is the
 * same thing already printed on screen underneath. So there is nothing for it
 * to analyse, and no comparison for it to go looking for. That matters more
 * than it might sound: `docs/ANALYTICS-PLAN.md` §2 bars two-variable findings
 * precisely because a model that scans for whichever pattern looks strongest is
 * a machine for manufacturing false ones. Sending it the data and asking what
 * it notices would be exactly that machine, wearing a friendlier voice.
 *
 * ── Why the output is verified rather than trusted ──────────────────────────
 *
 * A fluent model asked to summarise numbers will, sooner or later, round one,
 * invent one, add an encouraging clause, or explain a pattern by way of another
 * one. Each of those breaks a rule this app is built on, and none of them looks
 * wrong on the page — a fabricated statistic reads exactly like a real one.
 *
 * So the paragraph is checked mechanically before it is shown, and dropped
 * outright if it fails. The check is deliberately crude and one-directional:
 *
 *   1. **No number that was not in the source.** A summary legitimately omits
 *      figures; it may never introduce one. This catches the rounding and the
 *      invention together.
 *   2. **No recommending, no grading.** Still baseline — the app observes, and
 *      "you should start earlier" is an intervention that contaminates the
 *      measurement it came from (§3, rule 3).
 *   3. **No causal language.** "Because", "leads to", "linked to" — a
 *      relationship the app has explicitly refused to compute cannot arrive
 *      through the wording instead (§3, rule 4).
 *   4. **No essay.** A rewrite several times the length of its source has
 *      stopped summarising and started adding.
 *
 * Failing any of these means the paragraph is discarded, silently, and the view
 * falls back to the deterministic sentences. Never sanitised, never patched up:
 * a model that broke one rule is not a reliable source for the rest of the
 * sentence either.
 *
 * ── What this check cannot do ───────────────────────────────────────────────
 *
 * It compares numbers and scans for vocabulary. It cannot tell that a
 * number-free sentence has misattributed one routine's pattern to another, and
 * it cannot catch a paraphrase of a banned idea that avoids every banned word.
 * That residual risk is why the computed statements stay on screen underneath
 * rather than being replaced: the paragraph is an addition to the page, never
 * the only version of it.
 */

/** What is sent out. Only ready findings, and only their finished sentences —
 *  no raw observations, no dates, no identifiers. */
export interface PhrasingSource {
  statement: string;
  detail?: string;
}

/** Findings that have cleared their gate, reduced to their finished sentences.
 *  An ungated finding is deliberately excluded rather than sent with a caveat:
 *  a claim the app refuses to make is not one to hand to something that could
 *  make it sound supported.
 *
 *  Where the on-screen sentence includes something the user wrote — a routine's
 *  name, a step's title — the finding's model wording is sent instead: the
 *  same figures without the user's words. Those words are private writing, and
 *  text written by the user is also text that could try to instruct the model. */
export function phrasingSources(findings: Finding[]): PhrasingSource[] {
  return findings
    .filter((f) => f.ready && f.statement)
    .map((f) => ({
      statement: f.modelStatement ?? f.statement!,
      detail: (f.modelDetail ?? f.detail) || undefined,
    }));
}

/**
 * Words and phrases that cannot appear in a rewrite.
 *
 * Curated rather than exhaustive, and chosen to avoid false positives on
 * ordinary reporting vocabulary: "start" is barred only in "start doing", since
 * "starts at 07:00" is the very thing being reported. Each entry is matched
 * whole-word, case-insensitively.
 */
const BANNED: Record<'recommendation' | 'verdict' | 'causal', string[]> = {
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
  'Join them into ONE short paragraph — three sentences at most — that a person can read at a glance.',
  '',
  'Rules, all of which are absolute:',
  '- Use ONLY the figures given. Never introduce a number, a percentage or a time that is not in the input. Never round one.',
  '- Never recommend, suggest, encourage, congratulate or judge. No "should", no "try", no "good", no "well done".',
  '- Never explain one thing by another. No "because", no "due to", no "linked to". You have not been shown enough to know.',
  '- Never mention anything not in the input. If the input is thin, the paragraph is short.',
  '- Plain sentences. No headings, no bullet points, no markdown, no preamble like "Here is".',
  '',
  'Return the paragraph and nothing else.',
].join('\n');
