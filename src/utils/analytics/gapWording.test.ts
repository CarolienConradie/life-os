import { addDays, todayISO } from '../date';
import { buildFindings } from './findings';
import { BANNED_PHRASING_RULES } from './phrasing';
import { buildWeekdayProfile, thinnestWeekdayLabel } from './weekday';

/**
 * The line this feature walks, held by a test rather than by good intentions.
 *
 * `docs/ANALYTICS-PLAN.md` §3 rule 3 bans a recommendation, nudge or target
 * outright. Pointing at the gap is one short step from that — "needs 4 more"
 * becoming "log a check-in on Tuesday" is an easy and very tempting edit, and
 * it is the edit that would quietly turn the instrument into a coach.
 *
 * So every gap sentence the app can produce is run through the same banned
 * vocabulary the Gemini phrasing is held to. The verifier was written for a
 * language model's output; it works just as well on ours, and the strings here
 * are written by hand, which is exactly the case where nobody is watching.
 */

/** Every banned phrase, flattened, from the rules the edge function shares. */
const banned = Object.values(BANNED_PHRASING_RULES).flat();

function offendingPhrase(text: string): string | null {
  const haystack = text.toLowerCase();
  for (const phrase of banned) {
    const pattern = new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (pattern.test(haystack)) return phrase;
  }
  return null;
}

const TODAY = todayISO();

/**
 * A dataset deliberately too thin for anything: every finding is waiting, so
 * every gap this build can produce is reachable from one call.
 */
function sparseInput() {
  return {
    state: [
      {
        id: 's1',
        userId: 'u',
        eventDate: TODAY,
        slot: 'morning' as const,
        mood: 6,
        energy: 5,
        stress: 3,
        recordedAt: `${TODAY}T08:00:00.000Z`,
        updatedAt: `${TODAY}T08:00:00.000Z`,
      },
    ],
    moods: [],
    // Young enough that its gap describes how much of the window predates it.
    habits: [
      {
        id: 'h1',
        userId: 'u',
        name: 'Read',
        cadence: 'daily',
        targetPerPeriod: 1,
        completedDates: [],
        archived: false,
        createdAt: `${addDays(TODAY, -3)}T07:00:00.000Z`,
        updatedAt: `${TODAY}T07:00:00.000Z`,
      },
    ],
    tasks: [
      {
        id: 't1',
        userId: 'u',
        title: 'something',
        completed: true,
        completedAt: `${TODAY}T10:00:00.000Z`,
        dueDate: null,
      },
    ],
  } as unknown as Parameters<typeof buildFindings>[0];
}

describe('a gap describes the dataset, never what to do about it', () => {
  it('produces gaps at all, or this suite is checking nothing', () => {
    const findings = buildFindings(sparseInput(), 30, TODAY);
    const gaps = findings.filter((f) => f.gap).map((f) => f.gap!);
    expect(findings.length).toBeGreaterThan(0);
    expect(gaps.length).toBeGreaterThan(0);
  });

  it('uses none of the banned vocabulary in any gap it can produce', () => {
    const findings = buildFindings(sparseInput(), 30, TODAY);
    for (const f of findings) {
      if (!f.gap) continue;
      expect({ id: f.id, offending: offendingPhrase(f.gap) }).toEqual({
        id: f.id,
        offending: null,
      });
    }
  });

  it('keeps the wording clean on an empty dataset too', () => {
    // Some gaps only exist before anything is recorded at all — the coverage
    // one says there is no coverage to describe — so the sparse fixture, which
    // has a day in it, never reaches them.
    const empty = { state: [], moods: [], habits: [], tasks: [] } as unknown as Parameters<
      typeof buildFindings
    >[0];
    const gaps = buildFindings(empty, 30, TODAY).filter((f) => f.gap);
    expect(gaps.length).toBeGreaterThan(0);
    for (const f of gaps) {
      expect({ id: f.id, offending: offendingPhrase(f.gap!) }).toEqual({
        id: f.id,
        offending: null,
      });
    }
  });

  it('keeps the weekday wording clean too', () => {
    const profile = buildWeekdayProfile({ state: [], moods: [] }, 'mood', 30, TODAY);
    expect(offendingPhrase(thinnestWeekdayLabel(profile))).toBeNull();
  });

  it('would catch the obvious slip', () => {
    // The sentence this whole guard exists to keep out, proving the check bites.
    expect(offendingPhrase('Try to log a check-in on Tuesday.')).toBe('try to');
    expect(offendingPhrase('Aim for six Tuesdays.')).toBe('aim for');
  });
});
