import { ALL_STATE_MEASURES } from '@/constants/dailyState';
import { stateKey } from '@/store/dailyStateStore';
import type { DailyStateCheckInRow } from '@/types/database';
import { mergeByNaturalKey } from '@/utils/lww';

import { mapDailyState } from './mappers';

function row(patch: Partial<DailyStateCheckInRow> = {}): DailyStateCheckInRow {
  return {
    id: 'row-1',
    user_id: 'user-1',
    event_date: '2026-08-26',
    slot: 'morning',
    recorded_at: '2026-08-26T07:12:00.000Z',
    timezone: 'Africa/Johannesburg',
    source: 'manual',
    mood: null,
    energy: null,
    stress: null,
    anxiety: null,
    connection: null,
    motivation: null,
    sleep_quality: null,
    restedness: null,
    loneliness: null,
    life_satisfaction: null,
    self_efficacy: null,
    self_trust: null,
    agency: null,
    meaning: null,
    note: null,
    created_at: '2026-08-26T07:12:00.000Z',
    updated_at: '2026-08-26T07:12:00.000Z',
    ...patch,
  };
}

describe('mapDailyState', () => {
  it('maps every snake_case measure to its camelCase field', () => {
    const mapped = mapDailyState(
      row({
        mood: 7,
        energy: 6,
        stress: 3,
        anxiety: 2,
        connection: 8,
        motivation: 5,
        sleep_quality: 4,
        restedness: 4,
        loneliness: 1,
        life_satisfaction: 9,
        self_efficacy: 6,
        self_trust: 7,
        agency: 5,
        meaning: 8,
      }),
    );

    expect(mapped.sleepQuality).toBe(4);
    expect(mapped.lifeSatisfaction).toBe(9);
    expect(mapped.selfEfficacy).toBe(6);
    expect(mapped.selfTrust).toBe(7);
    // No measure may be silently dropped by the mapper.
    for (const m of ALL_STATE_MEASURES) expect(mapped[m]).not.toBeNull();
  });

  it('preserves null rather than coalescing to a default', () => {
    // The wellness_checkins defect: an imputed 6 is indistinguishable from a
    // reported 6. Nothing in this mapper may invent a number.
    const mapped = mapDailyState(row());
    for (const m of ALL_STATE_MEASURES) expect(mapped[m]).toBeNull();
  });

  it('carries event_date, recorded_at and timezone as three separate facts', () => {
    const mapped = mapDailyState(row({ recorded_at: '2026-08-27T09:00:00.000Z' }));

    expect(mapped.eventDate).toBe('2026-08-26');
    expect(mapped.recordedAt).toBe('2026-08-27T09:00:00.000Z');
    expect(mapped.timezone).toBe('Africa/Johannesburg');
  });

  it('leaves timezone undefined rather than guessing when the row has none', () => {
    expect(mapDailyState(row({ timezone: null })).timezone).toBeUndefined();
  });

  it('narrows slot and defaults an unknown one to morning', () => {
    expect(mapDailyState(row({ slot: 'evening' })).slot).toBe('evening');
    expect(mapDailyState(row({ slot: 'nonsense' })).slot).toBe('morning');
  });

  it('keeps a midday row a midday row', () => {
    // The case this test used to leave out. Migration 0044 made midday a slot;
    // the mapper kept narrowing to morning-or-evening, so every midday check-in
    // pulled from the server arrived as a morning one.
    expect(mapDailyState(row({ slot: 'midday' })).slot).toBe('midday');
  });

  it('lets a morning and a midday on the same day both survive a pull', () => {
    // What the narrowing actually broke: two server rows for one day collapsed
    // onto the same (date, slot) key, and one of the two answers was lost.
    const pulled = [row({ id: 'm', slot: 'morning' }), row({ id: 'd', slot: 'midday' })].map(
      mapDailyState,
    );
    const merged = mergeByNaturalKey([], pulled, stateKey);
    expect(merged.map((e) => e.slot).sort()).toEqual(['midday', 'morning']);
  });
});
