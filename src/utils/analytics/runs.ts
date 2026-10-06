import type { ISODateString } from '@/types';

import { addDays } from '../date';

/**
 * The shape of a set of days, not just its size.
 *
 * Six missed days in one stretch is a week that went wrong; six missed days
 * scattered across a month is ordinary life. Both report as six, which is why
 * every count of days in this folder that *could* describe its shape should.
 *
 * Nothing here is a finding on its own — it is the arithmetic two of them share.
 */

/** Lengths of consecutive-day runs in a set of dates, longest first. */
export function runLengths(dates: ISODateString[]): number[] {
  const sorted = [...new Set(dates)].sort();
  const lengths: number[] = [];
  let run = 0;
  let previous: ISODateString | null = null;

  for (const date of sorted) {
    run = previous !== null && addDays(previous, 1) === date ? run + 1 : 1;
    if (run === 1) lengths.push(1);
    else lengths[lengths.length - 1] = run;
    previous = date;
  }
  return lengths.sort((a, b) => b - a);
}

/**
 * Runs described in words: "one run of 4 days and 2 single days".
 *
 * Returns null when there is nothing to say about the shape — a single day, or
 * days that are all separate, where naming "3 single days" after a sentence that
 * already said "3 times" is the same fact twice.
 */
export function runsPhrase(dates: ISODateString[]): string | null {
  const lengths = runLengths(dates);
  const runs = lengths.filter((l) => l > 1);
  const singles = lengths.filter((l) => l === 1).length;
  if (runs.length === 0) return null;

  const runPart =
    runs.length === 1
      ? `one run of ${runs[0]} days`
      : `${runs.length} runs of ${runs.join(', ')} days`;
  if (singles === 0) return runPart;
  return `${runPart} and ${singles === 1 ? '1 single day' : `${singles} single days`}`;
}

/** The longest consecutive stretch in a set of dates. 0 when empty. */
export function longestRun(dates: ISODateString[]): number {
  return runLengths(dates)[0] ?? 0;
}
