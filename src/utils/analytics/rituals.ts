import type { ISODateString, SkippableRitual } from '@/types';

import { addDays, todayISO } from '../date';
import { type Finding, finding } from './gate';
import { runsPhrase } from './runs';

/**
 * The missingness log, read back.
 *
 * `ritualSkipStore` has recorded every "not today" on the morning start, the
 * midday check-in and the evening reflection since migration 0040, and nothing
 * has ever read it. That is the opposite of the usual problem: these are not
 * absences to be inferred, they are decisions the person made and the app wrote
 * down.
 *
 * ── Why this is a count and never a rate ────────────────────────────────────
 *
 * It would be easy to write "skipped on 6 of 30 days" — the rituals come round
 * daily, so the denominator looks obvious. It is not. A skip is only recorded
 * when the person was *in the app* to press it; a day they never opened the app
 * leaves no skip and no entry, so a rate would quietly pool two different
 * things:
 *
 *   - "I was here and chose not to"  — recorded
 *   - "I was not here at all"        — indistinguishable from the above in the
 *                                      absence of a row
 *
 * which is the exact distinction the skip log exists to preserve
 * (`services/ritualSkipService.ts`). So the finding states the count, describes
 * its shape, and leaves the denominator to the coverage finding, which is the
 * thing that actually knows how many days the app saw.
 *
 * Counting silence as a skip is right for a habit, where the occurrence either
 * happened or did not. It is wrong here, where the *record* of the decision is
 * the measurement.
 */

const RITUALS: SkippableRitual[] = ['morning', 'midday', 'evening'];

const RITUAL_WORD: Record<SkippableRitual, string> = {
  morning: 'Morning start',
  midday: 'Midday check-in',
  evening: 'Evening reflection',
};

/** The store's shape: date → rituals skipped that day. */
export type RitualSkipMap = Record<string, string[]>;

export interface RitualSkipRun {
  ritual: SkippableRitual;
  label: string;
  /** Days in the window the ritual was stood down, oldest first. */
  dates: ISODateString[];
}

export function buildRitualSkips(
  skips: RitualSkipMap,
  windowDays: number,
  today: ISODateString = todayISO(),
): RitualSkipRun[] {
  const from = addDays(today, -(windowDays - 1));
  return RITUALS.map((ritual) => ({
    ritual,
    label: RITUAL_WORD[ritual],
    dates: Object.entries(skips)
      .filter(([date, list]) => date >= from && date <= today && list.includes(ritual))
      .map(([date]) => date)
      .sort(),
  })).filter((r) => r.dates.length > 0);
}

/**
 * One finding per ritual that was stood down at all.
 *
 * Ungated, for the reason `substitutions` in `./routines.ts` is: a recorded
 * decision is not an estimate of a proportion, so one skip fully supports the
 * sentence "skipped once". The gate would have been needed by the rate, and
 * there is no rate.
 *
 * A ritual nobody skipped produces no card rather than a card saying zero. The
 * absence of a decision is not a finding, and "skipped 0 times" on three cards
 * is three lines of page saying nothing happened.
 */
export function buildRitualFindings(
  skips: RitualSkipMap,
  windowDays: number,
  today: ISODateString = todayISO(),
): Finding[] {
  return buildRitualSkips(skips, windowDays, today).map((run) => {
    const count = run.dates.length;
    const shape = runsPhrase(run.dates);

    return finding({
      id: `ritual-skips-${run.ritual}`,
      title: `${run.label} — days stood down`,
      n: count,
      // One recorded skip is one recorded skip.
      gate: 1,
      unit: 'recorded skips',
      figure: () => countWord(count),
      statement: () =>
        shape
          ? `Stood down ${countWord(count)} in this window — ${shape}.`
          : `Stood down ${countWord(count)} in this window, ${count === 1 ? 'on its own' : 'each on a separate day'}.`,
      detail: () => `Last on ${run.dates[run.dates.length - 1]}.`,
    });
  });
}

function countWord(n: number): string {
  return n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`;
}
