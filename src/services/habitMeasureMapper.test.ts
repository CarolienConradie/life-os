import type { HabitRow } from '@/types/database';

import { mapHabit } from './mappers';

/** The two jsonb columns from migration 0051, read defensively: a malformed
 *  value must drop out, not reach a screen as a target that can never be met. */

function row(over: Partial<HabitRow> = {}): HabitRow {
  return {
    id: 'h1',
    user_id: 'u',
    name: 'Water',
    description: null,
    icon: 'water-outline',
    color: '#5E7A6A',
    category: 'health',
    cadence: 'daily',
    target_per_period: 1,
    unit: null,
    completed_dates: [],
    skips: [],
    completion_log: [],
    schedule_days: null,
    interval_days: null,
    interval_start_date: null,
    month_day: null,
    nth_week: null,
    nth_weekday: null,
    reminder_enabled: false,
    reminder_time: null,
    reminder_weekday: null,
    archived: false,
    created_at: '2026-10-01T08:00:00.000Z',
    updated_at: '2026-10-01T08:00:00.000Z',
    ...over,
  };
}

describe('mapHabit: measures and amounts', () => {
  it('reads a measure and its amount log', () => {
    const h = mapHabit(
      row({
        measure: { kind: 'amount', target: 2000, unit: 'ml' },
        amount_log: [
          { date: '2026-10-13', value: 500, at: '2026-10-13T07:00:00.000Z' },
          { date: '2026-10-12', value: 2000, at: null },
        ],
      }),
    );
    expect(h.measure).toEqual({ kind: 'amount', target: 2000, unit: 'ml' });
    expect(h.amountLog).toHaveLength(2);
  });

  it('reads a row from before 0051 as a habit counted in taps', () => {
    const h = mapHabit(row());
    expect(h.measure).toBeUndefined();
    expect(h.amountLog).toBeUndefined();
  });

  it('drops a measure that could never be met, and malformed amounts', () => {
    expect(
      mapHabit(row({ measure: { kind: 'amount', target: 0, unit: 'ml' } })).measure,
    ).toBeUndefined();
    expect(
      mapHabit(row({ measure: { kind: 'litres', target: 2, unit: 'l' } })).measure,
    ).toBeUndefined();
    expect(
      mapHabit(row({ measure: { kind: 'amount', target: 2, unit: '' } })).measure,
    ).toBeUndefined();
    const h = mapHabit(
      row({
        amount_log: [
          { date: '2026-10-13', value: 'lots', at: null },
          { date: '2026-10-13', value: Number.NaN, at: null },
          { date: '2026-10-13', value: 250, at: 7 },
          { date: '2026-10-13', value: 250, at: null },
        ],
      }),
    );
    expect(h.amountLog).toEqual([{ date: '2026-10-13', value: 250, at: null }]);
  });
});

describe('mapHabit: notes and the timer', () => {
  it('keeps notes on real days with text, and drops the rest', () => {
    const h = mapHabit(
      row({
        notes: {
          '2026-10-13': 'On the train',
          '2026-10-14': '   ',
          'not-a-day': 'x',
          '2026-10-12': 7,
        },
      }),
    );
    expect(h.notes).toEqual({ '2026-10-13': 'On the train' });
    expect(mapHabit(row({ notes: {} })).notes).toBeUndefined();
    expect(mapHabit(row({ notes: ['On the train'] })).notes).toBeUndefined();
  });

  it('reads a running timer, and ignores a start that is not a time', () => {
    expect(mapHabit(row({ timer_started_at: '2026-10-14T07:00:00+00:00' })).timerStartedAt).toBe(
      '2026-10-14T07:00:00+00:00',
    );
    expect(mapHabit(row({ timer_started_at: 'soon' })).timerStartedAt).toBeUndefined();
    expect(mapHabit(row({ timer_started_at: null })).timerStartedAt).toBeUndefined();
  });
});

describe('mapHabit: start and end', () => {
  it('reads a start and an end that are days, and nothing else', () => {
    const h = mapHabit(row({ start_date: '2026-10-19', end_date: '2026-11-17' }));
    expect([h.startDate, h.endDate]).toEqual(['2026-10-19', '2026-11-17']);
    const none = mapHabit(row({ start_date: null, end_date: 'soon' }));
    expect([none.startDate, none.endDate]).toEqual([undefined, undefined]);
  });
});
