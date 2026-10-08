import type { DailyStateCheckIn } from '@/types';

import { addDays } from '../date';
import { awayDaysFinding, buildAwayDays, placeOf } from './away';

const TODAY = '2026-09-30';
const day = (n: number) => addDays(TODAY, -n);

function entry(date: string, timezone?: string): DailyStateCheckIn {
  return {
    id: `${date}-${timezone}`,
    userId: 'u',
    eventDate: date,
    slot: 'morning',
    recordedAt: `${date}T07:00:00.000Z`,
    source: 'manual',
    ...(timezone && { timezone }),
    mood: 6,
  } as DailyStateCheckIn;
}

/** Sixty days at home, with the given days answered from London. */
function record(londonDays: number[]) {
  return Array.from({ length: 60 }, (_, i) =>
    entry(day(i), londonDays.includes(i) ? 'Europe/London' : 'Africa/Johannesburg'),
  );
}

describe('away days', () => {
  it('finds the days answered from outside the usual zone', () => {
    const away = buildAwayDays(record([3, 4, 5]), 28, TODAY);
    expect(away.home).toBe('Africa/Johannesburg');
    expect(away.days.map((d) => d.date)).toEqual([day(5), day(4), day(3)]);
  });

  it('takes home from the whole record, not the window', () => {
    // A trip that fills a fortnight's window is still a trip.
    const away = buildAwayDays(record(Array.from({ length: 14 }, (_, i) => i)), 14, TODAY);
    expect(away.home).toBe('Africa/Johannesburg');
    expect(away.days).toHaveLength(14);
  });

  it('says where, by place rather than by zone id', () => {
    const f = awayDaysFinding(record([3, 4]), 28, TODAY)!;
    expect(f.statement).toBe(
      'Answered from outside Johannesburg on 2 days in this window — London.',
    );
  });

  it('compares the away days with nothing', () => {
    const f = awayDaysFinding(record([3]), 28, TODAY)!;
    expect(f.statement).not.toMatch(/%|against|than/);
    expect(f.detail).toContain('a question for the export');
  });

  it('produces no card without a trip', () => {
    expect(awayDaysFinding(record([]), 28, TODAY)).toBeNull();
  });

  it('ignores a check-in with no timezone rather than calling it away', () => {
    const state = [...record([]), entry(day(70))];
    expect(buildAwayDays(state, 91, TODAY).days).toEqual([]);
  });

  it('reads multi-part zone names', () => {
    expect(placeOf('America/Argentina/Buenos_Aires')).toBe('Buenos Aires');
  });
});
