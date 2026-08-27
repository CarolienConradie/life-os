import { renderHook } from '@testing-library/react-native';

import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import type { MoodCheckIn } from '@/types';
import { todayISO, yesterdayISO } from '@/utils';

import { useMoodAnalytics } from './useMoodAnalytics';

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

describe('useMoodAnalytics — local day attribution', () => {
  it('groups by the stored local date, not the UTC timestamp prefix', () => {
    // A check-in whose UTC day is *yesterday* but which the user made today —
    // the boundary case `timestamp.slice(0, 10)` filed on the wrong day.
    useMoodCheckInStore.setState({
      checkIns: [
        mk({ mood: 5, date: todayISO(), timestamp: `${yesterdayISO()}T23:30:00.000Z` }),
        mk({ mood: 1, date: yesterdayISO(), timestamp: `${yesterdayISO()}T09:00:00.000Z` }),
      ],
      loaded: true,
    });

    const { result } = renderHook(() => useMoodAnalytics());
    const byDate = new Map(
      [...result.current.bestDays, ...result.current.worstDays].map((d) => [d.date, d]),
    );

    expect(byDate.get(todayISO())?.avgMood).toBe(5);
    expect(byDate.get(yesterdayISO())?.avgMood).toBe(1);
  });

  it('counts a boundary check-in inside the weekly window', () => {
    useMoodCheckInStore.setState({
      // Local day is today; the UTC prefix is yesterday.
      checkIns: [mk({ mood: 4, date: todayISO(), timestamp: `${yesterdayISO()}T23:30:00.000Z` })],
      loaded: true,
    });

    const { result } = renderHook(() => useMoodAnalytics());

    expect(result.current.weeklyAvg).toBe(4);
    expect(result.current.monthlyAvg).toBe(4);
  });
});
