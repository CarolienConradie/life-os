import type { Finding } from '@/utils';
import { phrasingSources, verifyPhrasing } from '@/utils';

import { isSupabaseConfigured, supabase } from './supabase';

/**
 * Asks the `phrase-findings` edge function for one plain-language paragraph
 * over findings the app has already computed and gated.
 *
 * ── The client does not trust the server's answer ───────────────────────────
 *
 * `verifyPhrasing` runs here as well as in the function. That is not belt and
 * braces for its own sake: the function is a deploy target that can lag behind
 * the app, and the last check before anything reaches a screen belongs on the
 * device that owns the screen. Both import the same rules
 * (`supabase/functions/_shared/phrasingRules.ts`), and only the sentences are
 * sent — the function uses its own instruction, so none travels with them.
 *
 * The function also enforces a per-user daily allowance; past it the call
 * fails and, like every other failure, simply produces no paragraph.
 *
 * Every failure — not configured, offline, rejected, malformed — returns null
 * and the view shows the computed sentences instead. There is no error state to
 * surface: the paragraph is an addition to a page that is already complete
 * without it, so its absence is not a fault to report.
 *
 * `functions.invoke` attaches the current session's token, and the function
 * refuses anything else — so the demo account, which has no session, gets
 * `unavailable` and no paragraph. That is the right outcome twice over: demo
 * figures are generated, and generated figures are not worth an API call.
 */

export interface PhrasedSummary {
  text: string;
  /** Which model wrote it, for the attribution line. Never hidden — a sentence
   *  a machine wrote should say so. */
  model: string;
}

/** Where a phrasing attempt stopped. Returned for logging in development; the
 *  UI only ever distinguishes "have a paragraph" from "don't". */
export type PhrasingOutcome =
  | { status: 'ok'; summary: PhrasedSummary }
  | { status: 'unavailable' }
  | { status: 'nothing-to-say' }
  | { status: 'rejected'; reason: string };

export async function phraseFindings(findings: Finding[]): Promise<PhrasingOutcome> {
  if (!isSupabaseConfigured) return { status: 'unavailable' };

  const sources = phrasingSources(findings);
  // Nothing has cleared its gate yet. There is no paragraph to write, and
  // asking for one over an empty list invites an invented one.
  if (sources.length === 0) return { status: 'nothing-to-say' };

  let raw: unknown;
  try {
    const { data, error } = await supabase.functions.invoke('phrase-findings', {
      body: { sources },
    });
    if (error) return { status: 'unavailable' };
    raw = data;
  } catch {
    return { status: 'unavailable' };
  }

  const payload = raw as { text?: unknown; model?: unknown } | null;
  if (!payload || typeof payload.text !== 'string') return { status: 'unavailable' };

  const verdict = verifyPhrasing(sources, payload.text);
  if (!verdict.ok || !verdict.text) {
    return { status: 'rejected', reason: describe(verdict.rejection) };
  }

  return {
    status: 'ok',
    summary: {
      text: verdict.text,
      model: typeof payload.model === 'string' ? payload.model : 'a language model',
    },
  };
}

function describe(rejection: ReturnType<typeof verifyPhrasing>['rejection']): string {
  if (!rejection) return 'unknown';
  switch (rejection.reason) {
    case 'invented-number':
      return `introduced a figure that was not in the findings (${rejection.found})`;
    case 'banned-phrase':
      return `${rejection.rule} language ("${rejection.found}")`;
    case 'too-long':
      return `longer than the findings it summarises (${rejection.ratio.toFixed(1)}×)`;
    default:
      return rejection.reason;
  }
}
