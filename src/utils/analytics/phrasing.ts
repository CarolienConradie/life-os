import type { PhrasingSource } from '../../../supabase/functions/_shared/phrasingRules';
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
 * routine, a date or anything the user wrote — only the finished sentences, the
 * figures already printed on screen underneath. So there is nothing for it to
 * analyse, and no comparison for it to go looking for. That matters more than it
 * might sound: `docs/ANALYTICS-PLAN.md` §2 bars two-variable findings precisely
 * because a model that scans for whichever pattern looks strongest is a machine
 * for manufacturing false ones. Sending it the data and asking what it notices
 * would be exactly that machine, wearing a friendlier voice.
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
 * The instruction and the verifier live in `supabase/functions/_shared/phrasingRules.ts`,
 * which the Edge Function imports too: it uses that instruction, not one from
 * the request, and runs the same check before anything leaves the server. The
 * app checks again here — the function is a separate deploy that can lag behind.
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

export {
  // Re-exported under a clearer name so app code and its tests reach the banned
  // vocabulary the edge function uses, rather than keeping a second copy that
  // drifts. `utils/analytics/gapWording.test.ts` holds the hand-written gap
  // sentences to it.
  BANNED as BANNED_PHRASING_RULES,
  PHRASING_INSTRUCTION,
  type PhrasingRejection,
  type PhrasingSource,
  type PhrasingVerdict,
  verifyPhrasing,
} from '../../../supabase/functions/_shared/phrasingRules';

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
