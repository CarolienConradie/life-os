import type { Habit } from '@/types';

import { addDays } from '../date';
import { buildOccurrenceDataset } from './occurrences';

const TODAY = '2026-09-30'; // a Wednesday
const day = (n: number) => addDays(TODAY, -n);
/** A stored instant for a local wall-clock time, so its local day is the same in every zone. */
const at = (dateTime: string) => new Date(dateTime).toISOString();

function habit(over: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    userId: 'u',
    name: 'Read',
    icon: 'book-outline',
    color: '#000',
    category: 'learning',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    archived: false,
    createdAt: at(`${day(60)}T12:00:00`),
    updatedAt: `${TODAY}T12:00:00.000Z`,
    ...over,
  } as Habit;
}

const rows = (habits: Habit[], days = 14) => buildOccurrenceDataset({ habits }, days, TODAY);

describe('the occurrence dataset', () => {
  it('has one row per decided occurrence, and none for an undecided today', () => {
    expect(rows([habit()])).toHaveLength(13);
  });

  it('carries a per-month habit in whole months, with their ends', () => {
    // Created 1 August; September closes today, still undecided.
    const monthly = rows([habit({ cadence: 'perMonth', targetPerPeriod: 2 })], 90);
    expect(monthly.map((r) => [r.period, r.period_start, r.period_end])).toEqual([
      ['month', '2026-08-01', '2026-08-31'],
    ]);
    expect(monthly[0]!.day_of_week).toBeNull();
  });

  it('has no rows for a habit being broken: nothing was ever owed', () => {
    expect(rows([habit({ kind: 'quit', slipLog: [{ date: day(3), at: null }] })])).toEqual([]);
  });

  it('calls a due, unrecorded occurrence silent', () => {
    expect(rows([habit()]).every((r) => r.outcome === 'silent')).toBe(true);
  });

  it('carries a weekly habit in whole weeks, with no day-level fields', () => {
    const weekly = rows([habit({ cadence: 'weekly', targetPerPeriod: 3 })], 28);
    expect(weekly.length).toBeGreaterThan(0);
    for (const r of weekly) {
      expect(r.period).toBe('week');
      expect(new Date(`${r.period_start}T00:00:00`).getDay()).toBe(1);
      expect(r.day_of_week).toBeNull();
      expect(r.app_opened).toBeNull();
      expect(r.logged_same_day).toBeNull();
    }
  });

  it('gives a skip reason only to a period that was skipped', () => {
    // A week skipped early and then completed was not skipped.
    const weekly = habit({
      cadence: 'weekly',
      targetPerPeriod: 1,
      completedDates: [day(8)],
      skips: [{ date: day(9), keepStreak: false, reason: 'no_time', createdAt: day(9) }],
    });
    const week = rows([weekly], 28).find((r) => r.period_start <= day(8) && r.credited > 0)!;
    expect(week.outcome).toBe('logged');
    expect(week.skip_reason).toBeNull();
  });

  it('leaves out archived habits', () => {
    expect(rows([habit({ archived: true })])).toEqual([]);
  });

  it('never exports a habit by name', () => {
    const [r] = rows([habit({ name: 'Call my sister' })]);
    expect(JSON.stringify(r)).not.toContain('sister');
    expect(r!.habit_category).toBe('learning');
  });
});
