import type { ISODateString, MorningEntry, Reflection } from '@/types';

import { addDays, todayISO } from '../date';

/**
 * What you wrote, counted.
 *
 * The gratitude list and the nightly inventory are the richest thing in the
 * dataset and the only part no number reaches. This reads them the way the rest
 * of the app reads everything else: by counting, and by refusing to say more
 * than counting supports.
 *
 * ── Why there is no language model here ─────────────────────────────────────
 *
 * Two reasons, and neither is squeamishness about the technology.
 *
 * The first is the rule in `docs/ANALYTICS-PLAN.md` §3: no recommendations, no
 * verdicts, nothing that turns an observation into a target. Advice is what a
 * language model produces most naturally, and advice drawn from these
 * measurements changes the behaviour being measured. A count cannot moralise.
 *
 * The second is that this is the most private text in the app, and a word
 * frequency computed on the device is text that never leaves it. A model can
 * still be added later — behind an explicit opt-in, on a key whose provider
 * does not train on the input — and it should sit *beside* this, not replace
 * it: a theme you can verify by counting is worth more than a paragraph you
 * have to trust.
 *
 * ── What it does ────────────────────────────────────────────────────────────
 *
 * Recurring terms, counted in **days**, not mentions — writing "coffee" three
 * times on Tuesday is one Tuesday, the same one-vote-per-day rule the weekday
 * profile uses. A term has to appear on several separate days before it is
 * called recurring, because a word used twice in one entry is a sentence, not a
 * theme.
 */

/** Days a term must appear on before it is worth naming as recurring. */
export const THEME_MIN_DAYS = 3;

/** Entries a source needs before any of it is summarised. Below this, "themes"
 *  would just be a transcript of one week. */
export const WRITING_MIN_ENTRIES = 5;

export type WritingSource = 'gratitude' | 'intention' | 'wentWell' | 'challenged' | 'learned';

export interface WritingTheme {
  term: string;
  /** Distinct days the term appeared on. */
  days: number;
  /** The shortest line it appeared in — a theme you can check against the
   *  writing it came from, rather than a word floating on its own. */
  example: string;
}

export interface WritingSummary {
  source: WritingSource;
  label: string;
  /** What the reader is looking at, in their own words. */
  question: string;
  /** Days with something written for this source. */
  entries: number;
  /** Total words written into it, across the window. */
  words: number;
  /** Median words per entry — how much you tend to write, not how much in total. */
  typicalWords: number;
  themes: WritingTheme[];
  ready: boolean;
  /** Entries still needed before anything is summarised. */
  shortfall: number;
}

export interface WritingInput {
  mornings: MorningEntry[];
  reflections: Reflection[];
}

const LABELS: Record<WritingSource, { label: string; question: string }> = {
  gratitude: { label: 'Gratitude', question: 'What you were grateful for' },
  intention: { label: 'Intention', question: 'What you set out to do' },
  wentWell: { label: 'What went well', question: 'What you said went well' },
  challenged: { label: 'What challenged you', question: 'What you said was hard' },
  learned: { label: 'What you learned', question: 'What you took from the day' },
};

/**
 * Words carrying no subject matter.
 *
 * Deliberately a plain list rather than a clever filter: it is auditable, it is
 * obvious why each word is here, and a reader who disagrees can see exactly
 * what was dropped. Frequency-based stopword detection would silently discard
 * whatever you happen to write about most, which is the one thing this is for.
 */
const STOPWORDS = new Set([
  'a',
  'about',
  'after',
  'again',
  'all',
  'also',
  'am',
  'an',
  'and',
  'any',
  'are',
  'as',
  'at',
  'back',
  'be',
  'because',
  'been',
  'before',
  'being',
  'but',
  'by',
  'can',
  'could',
  'day',
  'did',
  'do',
  'does',
  'doing',
  'done',
  'down',
  'each',
  'even',
  'every',
  'feel',
  'feeling',
  'felt',
  'few',
  'first',
  'for',
  'from',
  'get',
  'getting',
  'go',
  'going',
  'good',
  'got',
  'had',
  'has',
  'have',
  'having',
  'he',
  'her',
  'here',
  'him',
  'his',
  'how',
  'i',
  'if',
  'in',
  'into',
  'is',
  'it',
  'its',
  'just',
  'keep',
  'kept',
  'know',
  'less',
  'like',
  'little',
  'lot',
  'made',
  'make',
  'making',
  'me',
  'more',
  'most',
  'much',
  'my',
  'myself',
  'need',
  'needed',
  'no',
  'not',
  'instead',
  'now',
  'of',
  'off',
  'on',
  'once',
  'one',
  'only',
  'or',
  'other',
  'our',
  'out',
  'over',
  'own',
  'rather',
  'really',
  'said',
  'same',
  'she',
  'should',
  'so',
  'some',
  'still',
  'such',
  'take',
  'taken',
  'than',
  'that',
  'the',
  'their',
  'them',
  'then',
  'there',
  'these',
  'they',
  'thing',
  'things',
  'think',
  'this',
  'those',
  'through',
  'time',
  'to',
  'today',
  'too',
  'took',
  'try',
  'trying',
  'under',
  'until',
  'up',
  'us',
  'very',
  'was',
  'way',
  'we',
  'well',
  'went',
  'were',
  'what',
  'when',
  'where',
  'which',
  'while',
  'who',
  'why',
  'will',
  'with',
  'without',
  'would',
  'yet',
  'you',
  'your',
]);

/** Words → normalised tokens. Punctuation and possessives go; nothing is stemmed
 *  beyond a plural collapse applied later, where the corpus can justify it. */
function tokenise(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .split(/[^a-zÀ-ɏ]+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1]! + sorted[mid]!) / 2) : sorted[mid]!;
}

/** One day's writing for a source: the lines, kept separate so an example can
 *  be quoted back. */
interface DayText {
  date: ISODateString;
  lines: string[];
}

function collect(
  input: WritingInput,
  source: WritingSource,
  from: ISODateString,
  to: ISODateString,
): DayText[] {
  const days: DayText[] = [];
  const inWindow = (date: ISODateString) => date >= from && date <= to;

  if (source === 'gratitude') {
    for (const m of input.mornings) {
      if (!inWindow(m.date)) continue;
      const lines = (m.gratitudeList ?? []).map((g) => g.trim()).filter(Boolean);
      if (lines.length) days.push({ date: m.date, lines });
    }
    // The evening flow asks for gratitude too; it is the same act, so it counts
    // toward the same theme rather than a second, thinner list.
    for (const r of input.reflections) {
      if (!inWindow(r.date)) continue;
      const lines = (r.gratitude ?? []).map((g) => g.trim()).filter(Boolean);
      if (!lines.length) continue;
      const existing = days.find((d) => d.date === r.date);
      if (existing) existing.lines.push(...lines);
      else days.push({ date: r.date, lines });
    }
    return days;
  }

  if (source === 'intention') {
    for (const m of input.mornings) {
      if (!inWindow(m.date)) continue;
      const line = m.dailyIntention?.trim();
      if (line) days.push({ date: m.date, lines: [line] });
    }
    return days;
  }

  for (const r of input.reflections) {
    if (!inWindow(r.date)) continue;
    const line = r[source]?.trim();
    if (line) days.push({ date: r.date, lines: [line] });
  }
  return days;
}

/**
 * Collapse a plural into its singular **only when both forms were written**.
 *
 * A stemmer would turn "stress" into "stres" and "focus" into "focu"; this only
 * merges a pair the writing itself contains, so it can never invent a word the
 * reader never used.
 */
function foldPlurals(counts: Map<string, Set<string>>): Map<string, Set<string>> {
  const folded = new Map(counts);
  for (const term of [...folded.keys()]) {
    if (!term.endsWith('s') || term.endsWith('ss')) continue;
    const singular = term.slice(0, -1);
    const target = folded.get(singular);
    if (!target) continue;
    for (const date of folded.get(term)!) target.add(date);
    folded.delete(term);
  }
  return folded;
}

function summarise(source: WritingSource, days: DayText[]): WritingSummary {
  const perTerm = new Map<string, Set<string>>();
  const examples = new Map<string, string>();
  const lengths: number[] = [];
  let words = 0;

  for (const day of days) {
    const text = day.lines.join(' ');
    const dayWords = wordCount(text);
    words += dayWords;
    lengths.push(dayWords);

    // A term is credited to the day, once, however often it was written.
    for (const term of new Set(tokenise(text))) {
      const dates = perTerm.get(term);
      if (dates) dates.add(day.date);
      else perTerm.set(term, new Set([day.date]));

      const line = day.lines.find((l) => tokenise(l).includes(term));
      const current = examples.get(term);
      if (line && (!current || line.length < current.length)) examples.set(term, line);
    }
  }

  const themes: WritingTheme[] = [...foldPlurals(perTerm).entries()]
    .map(([term, dates]) => ({
      term,
      days: dates.size,
      example: examples.get(term) ?? examples.get(`${term}s`) ?? '',
    }))
    .filter((t) => t.days >= THEME_MIN_DAYS)
    .sort((a, b) => b.days - a.days || a.term.localeCompare(b.term));

  const ready = days.length >= WRITING_MIN_ENTRIES;

  return {
    source,
    ...LABELS[source],
    entries: days.length,
    words,
    typicalWords: median(lengths),
    themes: ready ? themes : [],
    ready,
    shortfall: ready ? 0 : WRITING_MIN_ENTRIES - days.length,
  };
}

/** Every written source, summarised over the last `days` days. */
export function buildWritingSummaries(
  input: WritingInput,
  days: number,
  today: ISODateString = todayISO(),
): WritingSummary[] {
  const from = addDays(today, -(days - 1));
  const sources: WritingSource[] = ['gratitude', 'intention', 'wentWell', 'challenged', 'learned'];
  return sources.map((source) => summarise(source, collect(input, source, from, today)));
}
