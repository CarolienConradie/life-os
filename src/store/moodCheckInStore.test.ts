import type { MoodCheckIn } from '@/types';
import { todayISO, toISODate } from '@/utils';

import { useMoodCheckInStore } from './moodCheckInStore';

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

  it('remove drops the check-in locally', async () => {
    const a = mk({ id: 'a' });
    const b = mk({ id: 'b' });
    useMoodCheckInStore.setState({ checkIns: [a, b], loaded: true });

    await useMoodCheckInStore.getState().remove('a');

    expect(useMoodCheckInStore.getState().checkIns.map((c) => c.id)).toEqual(['b']);
  });
});
