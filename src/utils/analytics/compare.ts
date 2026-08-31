import type { DailyStateCheckIn, ISODateString, MoodCheckIn } from '@/types';

import { addDays, todayISO } from '../date';
import { EVIDENCE_GATES } from './gate';

/**
 * This window against the one before it.
 *
 * Still one variable at a time — the same measure, two stretches of calendar —
 * so it stays inside the rule that bars relating two *variables*. What it adds
 * is the only comparison a person actually asks for unprompted: "is this
 * different from before?"
 *
 * Deliberately verdict-free. The delta is reported as a number and a direction
 * and nothing else: no colour for better or worse, no arrow that means good. A
 * lower stress mean is not an achievement and a lower mood mean is not a
 * failure — both are measurements, and the moment the app grades them it starts
 * changing what it is measuring.
 */

export type CompareMeasure = 'mood' | 'energy' | 'stress';

export interface WindowComparison {
  measure: CompareMeasure;
  label: string;
  /** Mean over the current window, null when below the gate. */
  current: number | null;
  /** Mean over the window immediately before it. */
  previous: number | null;
  currentN: number;
  previousN: number;
  /** current − previous, null unless both sides cleared the gate. */
  delta: number | null;
  /** True when both windows carry enough observations to be compared. */
  ready: boolean;
  /** Observations still needed by the thinner side. */
  shortfall: number;
}

const LABELS: Record<CompareMeasure, string> = {
  mood: 'Mood',
  energy: 'Energy',
  stress: 'Stress',
};

export interface CompareInput {
  state: DailyStateCheckIn[];
  moods: MoodCheckIn[];
}

/** Daily means for one measure between two dates, inclusive. */
function dailyMeans(
  input: CompareInput,
  measure: CompareMeasure,
  from: ISODateString,
  to: ISODateString,
): number[] {
  const perDay = new Map<ISODateString, number[]>();
  const add = (date: ISODateString, value: number | null | undefined) => {
    if (value == null || date < from || date > to) return;
    const cur = perDay.get(date);
    if (cur) cur.push(value);
    else perDay.set(date, [value]);
  };

  for (const entry of input.state) add(entry.eventDate, entry[measure]);
  for (const m of input.moods) {
    if ((m.moodScale ?? 5) !== 10) continue;
    add(m.date, m[measure]);
  }

  // One value per day, as in the weekday profile: a day you checked in four
  // times is still one day of your life.
  return [...perDay.values()].map((vs) => vs.reduce((sum, v) => sum + v, 0) / vs.length);
}

function mean(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * Compare the last `days` days with the `days` before that.
 *
 * Both sides are gated at `mean` (5 days) independently: a full current window
 * against three days of history is not a comparison, and showing it as one
 * would be the most flattering-looking number on the page and the least real.
 */
export function buildComparison(
  input: CompareInput,
  days: number,
  today: ISODateString = todayISO(),
  measures: CompareMeasure[] = ['mood', 'energy', 'stress'],
): WindowComparison[] {
  const currentFrom = addDays(today, -(days - 1));
  const previousTo = addDays(currentFrom, -1);
  const previousFrom = addDays(previousTo, -(days - 1));

  return measures.map((measure) => {
    const current = dailyMeans(input, measure, currentFrom, today);
    const previous = dailyMeans(input, measure, previousFrom, previousTo);
    const gate = EVIDENCE_GATES.mean;
    const ready = current.length >= gate && previous.length >= gate;

    return {
      measure,
      label: LABELS[measure],
      current: current.length >= gate ? mean(current) : null,
      previous: previous.length >= gate ? mean(previous) : null,
      currentN: current.length,
      previousN: previous.length,
      delta: ready ? mean(current) - mean(previous) : null,
      ready,
      shortfall: ready ? 0 : gate - Math.min(current.length, previous.length),
    };
  });
}
