import type { ISODateString, StateMeasure, StateSlot } from '@/types';

/**
 * Every dated change to what the check-ins ask — the instrument-change ledger.
 *
 * The questions live in code (`dailyState.ts`, the quick check-in), so a
 * change ships with a deploy and nothing in a stored row says which version it
 * was answered to. A series that crosses one of these dates is two
 * instruments joined end to end, and a difference across the join can be the
 * questions rather than the person. The mood scale change was handled by hand
 * in `buildMoodSeries`; this is the general record, read back wherever a
 * window crosses an entry, and exported so a notebook can split a series
 * there.
 *
 * One row per affected question, so it exports as a table. `date` is the first
 * day that may carry the new version: the day the change shipped. Readings on
 * that day can be either — the app updates when it is next opened.
 *
 * Kept honest by `instrumentChanges.test.ts`, which snapshots the questionnaire
 * and fails on any edit to it until the snapshot is updated — and the snapshot
 * says to add a row here first. A wording change is a measurement change, not
 * a copy tweak.
 */
export interface InstrumentChange {
  date: ISODateString;
  /** `wording` — the question text changed. `scale` — the answer range
   *  changed. `added` — the question began being asked here. */
  kind: 'wording' | 'scale' | 'added';
  /** `state` — the morning, midday and evening check-ins. `quick` — the quick
   *  mood check-in. */
  source: 'state' | 'quick';
  /** The state check-in's slot; null for the quick check-in. */
  slot: StateSlot | null;
  measure: StateMeasure;
  /** The question or scale before, when there was one. */
  before: string | null;
  after: string | null;
  /** Where the change is recorded: a migration, or the commit that shipped it. */
  ref: string;
}

const MIGRATION_0041 = 'migration 0041 (commit d3d8446)';
const MIGRATION_0044 = 'migration 0044 (commit cb60a4d)';
const MOMENTARY_WORDING = 'commit cb60a4d';

export const INSTRUMENT_CHANGES: InstrumentChange[] = [
  // The quick check-in moves onto the rituals' scale and starts asking the two
  // momentary measures it shares with them. Rows before it are 1–5 and carry
  // a hardcoded 5 for energy and stress; every series excludes them.
  {
    date: '2026-08-27',
    kind: 'scale',
    source: 'quick',
    slot: null,
    measure: 'mood',
    before: '1–5',
    after: '1–10',
    ref: MIGRATION_0041,
  },
  {
    date: '2026-08-27',
    kind: 'added',
    source: 'quick',
    slot: null,
    measure: 'energy',
    before: null,
    after: '1–10',
    ref: MIGRATION_0041,
  },
  {
    date: '2026-08-27',
    kind: 'added',
    source: 'quick',
    slot: null,
    measure: 'stress',
    before: null,
    after: '1–10',
    ref: MIGRATION_0041,
  },
  // Midday becomes a state check-in, asking the momentary block. A daily mean
  // that pools the slots starts including a third reading from here.
  ...(['mood', 'energy', 'stress', 'anxiety'] as const).map((measure): InstrumentChange => ({
    date: '2026-09-01',
    kind: 'added',
    source: 'state',
    slot: 'midday',
    measure,
    before: null,
    after: null,
    ref: MIGRATION_0044,
  })),
  // The momentary block, one wording for every slot. Morning and evening had
  // asked the same things in different words.
  {
    date: '2026-09-01',
    kind: 'wording',
    source: 'state',
    slot: 'morning',
    measure: 'energy',
    before: 'How much energy do I currently have?',
    after: 'How much energy do I have right now?',
    ref: MOMENTARY_WORDING,
  },
  {
    date: '2026-09-01',
    kind: 'wording',
    source: 'state',
    slot: 'morning',
    measure: 'stress',
    before: 'How stressed do I currently feel?',
    after: 'How stressed do I feel right now?',
    ref: MOMENTARY_WORDING,
  },
  {
    date: '2026-09-01',
    kind: 'wording',
    source: 'state',
    slot: 'morning',
    measure: 'anxiety',
    before: 'How anxious or on edge do I currently feel?',
    after: 'How anxious or on edge do I feel right now?',
    ref: MOMENTARY_WORDING,
  },
  {
    date: '2026-09-01',
    kind: 'wording',
    source: 'state',
    slot: 'evening',
    measure: 'stress',
    before: 'How stressed do I feel?',
    after: 'How stressed do I feel right now?',
    ref: MOMENTARY_WORDING,
  },
  {
    date: '2026-09-01',
    kind: 'wording',
    source: 'state',
    slot: 'evening',
    measure: 'anxiety',
    before: 'How anxious or on edge do I feel?',
    after: 'How anxious or on edge do I feel right now?',
    ref: MOMENTARY_WORDING,
  },
];
