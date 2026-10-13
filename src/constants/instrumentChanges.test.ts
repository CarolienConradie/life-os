import type { StateSlot } from '@/types';

import {
  EVENING_STATE_VARIABLES,
  MIDDAY_STATE_VARIABLES,
  MORNING_STATE_VARIABLES,
  STATE_SCALE_MAX,
  STATE_SCALE_MIN,
} from './dailyState';
import { INSTRUMENT_CHANGES } from './instrumentChanges';

/**
 * The questionnaire as it stands, word for word.
 *
 * If this test fails, a question, its scale labels, a slot's question list or
 * the scale itself changed. That is a measurement change: readings before and
 * after it answer different questions. Before updating the snapshot below, add
 * a row for every affected question to `INSTRUMENT_CHANGES`, dated the day the
 * change ships, with the old wording in `before`. Then update the snapshot.
 */
const SCALE = [1, 10];
const QUESTIONNAIRE: [StateSlot, string, string, string, string][] = [
  ['morning', 'mood', 'How do I feel right now?', 'Extremely low', 'Excellent'],
  ['morning', 'energy', 'How much energy do I have right now?', 'Drained', 'Full'],
  ['morning', 'stress', 'How stressed do I feel right now?', 'Not at all', 'Extremely'],
  ['morning', 'anxiety', 'How anxious or on edge do I feel right now?', 'Settled', 'On edge'],
  [
    'morning',
    'motivation',
    'How motivated do I currently feel to engage with my day?',
    'Not at all',
    'Very',
  ],
  ['morning', 'sleepQuality', 'How well do I feel I slept?', 'Badly', 'Very well'],
  ['morning', 'restedness', 'How rested do I feel?', 'Exhausted', 'Fully rested'],
  [
    'morning',
    'connection',
    'How connected to other people do I feel this morning?',
    'Disconnected',
    'Closely connected',
  ],
  ['midday', 'mood', 'How do I feel right now?', 'Extremely low', 'Excellent'],
  ['midday', 'energy', 'How much energy do I have right now?', 'Drained', 'Full'],
  ['midday', 'stress', 'How stressed do I feel right now?', 'Not at all', 'Extremely'],
  ['midday', 'anxiety', 'How anxious or on edge do I feel right now?', 'Settled', 'On edge'],
  ['evening', 'mood', 'How do I feel right now?', 'Extremely low', 'Excellent'],
  ['evening', 'energy', 'How much energy do I have right now?', 'Drained', 'Full'],
  ['evening', 'stress', 'How stressed do I feel right now?', 'Not at all', 'Extremely'],
  ['evening', 'anxiety', 'How anxious or on edge do I feel right now?', 'Settled', 'On edge'],
  ['evening', 'loneliness', 'How lonely did I feel today?', 'Not at all', 'Very lonely'],
  [
    'evening',
    'lifeSatisfaction',
    'Overall, how satisfied am I with today?',
    'Not at all',
    'Very satisfied',
  ],
  [
    'evening',
    'selfEfficacy',
    'How confident do I feel in my ability to follow through on things that matter to me?',
    'Not at all',
    'Very confident',
  ],
  [
    'evening',
    'selfTrust',
    'How well did I keep the promises I made to myself today?',
    'Not at all',
    'Fully',
  ],
  [
    'evening',
    'agency',
    'How much did I feel in control of my actions today?',
    'Not at all',
    'Fully in control',
  ],
  ['evening', 'meaning', 'How meaningful did today feel?', 'Not at all', 'Deeply meaningful'],
  [
    'evening',
    'connection',
    'How connected to other people did I feel today?',
    'Disconnected',
    'Closely connected',
  ],
];

function current(): [StateSlot, string, string, string, string][] {
  return (
    [
      ['morning', MORNING_STATE_VARIABLES],
      ['midday', MIDDAY_STATE_VARIABLES],
      ['evening', EVENING_STATE_VARIABLES],
    ] as const
  ).flatMap(([slot, variables]) =>
    variables.map((v): [StateSlot, string, string, string, string] => [
      slot,
      v.id,
      v.question,
      v.lowLabel,
      v.highLabel,
    ]),
  );
}

describe('the questionnaire cannot change without a dated record', () => {
  it('asks exactly what the snapshot says — see the note above before updating it', () => {
    expect([STATE_SCALE_MIN, STATE_SCALE_MAX]).toEqual(SCALE);
    expect(current()).toEqual(QUESTIONNAIRE);
  });

  it('ends every wording change on the question as it is asked now', () => {
    // The latest wording row for a question must name today's text, or the
    // ledger has fallen behind the questions.
    const latest = new Map<string, string>();
    for (const c of [...INSTRUMENT_CHANGES].sort((a, b) => a.date.localeCompare(b.date))) {
      if (c.kind === 'wording' && c.source === 'state')
        latest.set(`${c.slot}/${c.measure}`, c.after!);
    }
    for (const [key, after] of latest) {
      const [slot, measure] = key.split('/');
      const asked = current().find(([s, m]) => s === slot && m === measure);
      expect(asked?.[2]).toBe(after);
    }
  });

  it('names only questions the state check-in asks in that slot', () => {
    for (const c of INSTRUMENT_CHANGES.filter((x) => x.source === 'state')) {
      expect(current().some(([s, m]) => s === c.slot && m === c.measure)).toBe(true);
    }
  });

  it('keeps every row complete enough to read without the code', () => {
    for (const c of INSTRUMENT_CHANGES) {
      expect(c.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(c.ref.length).toBeGreaterThan(0);
      if (c.kind === 'wording') expect(c.before && c.after).toBeTruthy();
      if (c.source === 'quick') expect(c.slot).toBeNull();
    }
  });
});
