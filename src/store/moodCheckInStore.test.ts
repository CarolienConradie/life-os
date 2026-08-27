import type { MoodCheckIn } from '@/types';
import { todayISO, toISODate, yesterdayISO } from '@/utils';

import { selectTodayMoodCheckIns, useMoodCheckInStore } from './moodCheckInStore';

function mk(patch: Partial<MoodCheckIn> = {}): MoodCheckIn {
  return {
    id: `mood_${Math.random().toString(36).slice(2)}`,
    userId: 'local',
    timestamp: new Date().toISOString(),
    date: todayISO(),
    mood: 3,
    moodScale: 5,
    emotions: [],
    energy: 5,
    stress: 5,
    ...patch,
  };
}

beforeEach(() => {
  useMoodCheckInStore.setState({ checkIns: [], loaded: true });
});

describe('mood check-ins — local day attribution (audit C2)', () => {
  it('stamps a new check-in with the local calendar day, not the UTC one', async () => {
    await useMoodCheckInStore.getState().add({ mood: 4, emotions: [], energy: 5, stress: 5 });

    const entry = useMoodCheckInStore.getState().checkIns[0]!;
    expect(entry.date).toBe(todayISO());
    // The two only agree inside UTC±0; `date` must track the *local* day.
    expect(entry.date).toBe(toISODate(new Date(entry.timestamp)));
  });

  it('selects today by the stored local date', () => {
    const today = mk({ id: 'today', date: todayISO() });
    const yesterday = mk({ id: 'yesterday', date: yesterdayISO() });
    useMoodCheckInStore.setState({ checkIns: [today, yesterday], loaded: true });

    const result = selectTodayMoodCheckIns(useMoodCheckInStore.getState());

    expect(result.map((c) => c.id)).toEqual(['today']);
  });

  it('does not misfile a check-in whose UTC day differs from its local day', () => {
    // A UTC timestamp that belongs to the *previous* local day in any negative
    // offset — the exact case the old `timestamp.startsWith(today)` filter got
    // wrong. What matters is that selection follows `date`, not the timestamp.
    const entry = mk({
      id: 'boundary',
      date: todayISO(),
      timestamp: `${yesterdayISO()}T23:30:00.000Z`,
    });
    useMoodCheckInStore.setState({ checkIns: [entry], loaded: true });

    expect(selectTodayMoodCheckIns(useMoodCheckInStore.getState()).map((c) => c.id)).toEqual([
      'boundary',
    ]);
  });

  it('remove drops the check-in locally', async () => {
    const a = mk({ id: 'a' });
    const b = mk({ id: 'b' });
    useMoodCheckInStore.setState({ checkIns: [a, b], loaded: true });

    await useMoodCheckInStore.getState().remove('a');

    expect(useMoodCheckInStore.getState().checkIns.map((c) => c.id)).toEqual(['b']);
  });
});
