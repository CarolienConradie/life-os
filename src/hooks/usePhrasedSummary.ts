import { useEffect, useRef, useState } from 'react';

import { type PhrasedSummary, phraseFindings } from '@/services/phrasingService';
import { useSettingsStore } from '@/store/settingsStore';
import type { Finding } from '@/utils';
import { phrasingSources } from '@/utils';

/**
 * One plain-language paragraph over a set of findings, or nothing.
 *
 * ── Why the key is the sentences themselves ─────────────────────────────────
 *
 * Analytics recomputes its findings on every render — a window change, a
 * measure change, a store touch anywhere. Keying the request on the findings
 * *object* would fire a network call per render; keying it on the window or the
 * view would miss a genuine change within one. The finished sentences are the
 * only thing the request actually depends on, so they are the key: identical
 * sentences never ask twice, and any change to them asks again.
 *
 * Results are cached for the session. A paragraph is a rewording of numbers
 * that have not changed, so re-fetching it on every visit to the tab would
 * spend a request to produce the same sentence.
 */
export function usePhrasedSummary(findings: Finding[]): {
  summary: PhrasedSummary | null;
  loading: boolean;
} {
  const enabled = useSettingsStore((s) => s.plainLanguageSummaries);
  const [summary, setSummary] = useState<PhrasedSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const cache = useRef(new Map<string, PhrasedSummary | null>());

  const key = enabled
    ? phrasingSources(findings)
        .map((s) => s.statement)
        .join('|')
    : '';

  useEffect(() => {
    if (!enabled || !key) {
      setSummary(null);
      setLoading(false);
      return;
    }
    if (cache.current.has(key)) {
      setSummary(cache.current.get(key) ?? null);
      setLoading(false);
      return;
    }

    // The request outlives the render that started it; a window switched
    // mid-flight must not have the previous window's paragraph land on it.
    let live = true;
    setLoading(true);
    void phraseFindings(findings).then((outcome) => {
      const result = outcome.status === 'ok' ? outcome.summary : null;
      // Cached either way, including a refusal: a paragraph the verifier
      // rejected will be rejected again on the same input, and retrying it on
      // every render would be a loop of failing requests.
      cache.current.set(key, result);
      if (!live) return;
      setSummary(result);
      setLoading(false);
      if (__DEV__ && outcome.status === 'rejected') {
        console.warn(`[LifeOS] plain-language summary rejected: ${outcome.reason}`);
      }
    });
    return () => {
      live = false;
    };
    // `findings` is intentionally absent: `key` is its content, and the array
    // identity changes on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);

  return { summary, loading };
}
