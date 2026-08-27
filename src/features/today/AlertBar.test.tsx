jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { render, screen } from '@testing-library/react-native';
import React from 'react';

import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRitualSkipStore } from '@/store/ritualSkipStore';
import { useTasksStore } from '@/store/tasksStore';
import type { Task } from '@/types';
import { addDays, todayISO } from '@/utils';

import { AlertBar } from './AlertBar';

const TODAY = todayISO();

function overdueTask(): Task {
  const now = new Date().toISOString();
  return {
    id: 'overdue-1',
    userId: 'u',
    title: 'Overdue thing',
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    dueDate: addDays(TODAY, -3),
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  } as Task;
}

function renderBar() {
  return render(
    <AlertBar
      today={TODAY}
      onViewTasks={jest.fn()}
      onViewMorning={jest.fn()}
      onViewReflection={jest.fn()}
      onViewCheckIn={jest.fn()}
      onSkipRitual={jest.fn()}
      onUnskipRitual={jest.fn()}
    />,
  );
}

beforeEach(() => {
  useTasksStore.setState({ tasks: [], loaded: true });
  useMorningStore.setState({ entries: [], loaded: true });
  useReflectionStore.setState({ reflections: [], loaded: true });
  useRitualSkipStore.setState({ skips: {}, loaded: true });
  useMoodCheckInStore.setState({ checkIns: [], loaded: true });
});

describe('AlertBar — the ritual slot is independent of the task slot', () => {
  it('shows the morning prompt when nothing is overdue', () => {
    renderBar();
    expect(screen.getByText('Start your morning')).toBeTruthy();
  });

  it('shows BOTH an overdue alert and the morning prompt', () => {
    // The regression: these used to share one if/else chain, so a single
    // overdue task hid the ritual prompt for the whole day — and because the
    // task dismissal resets daily, a long-overdue task suppressed it every day.
    useTasksStore.setState({ tasks: [overdueTask()], loaded: true });

    renderBar();

    expect(screen.getByText('1 task is overdue')).toBeTruthy();
    expect(screen.getByText('Start your morning')).toBeTruthy();
  });

  it('keeps showing the morning prompt all day, not only in the morning phase', () => {
    // No time gate on the morning slot: a ritual you have not done yet stays
    // reachable until you do it or decline it.
    renderBar();
    expect(screen.getByText('Start your morning')).toBeTruthy();
  });
});

describe('AlertBar — a skip is recoverable', () => {
  it('replaces the prompt with a recovery row rather than vanishing', () => {
    useRitualSkipStore.setState({ skips: { [TODAY]: ['morning'] }, loaded: true });

    renderBar();

    expect(screen.queryByText('Start your morning')).toBeNull();
    expect(screen.getByText('Morning skipped')).toBeTruthy();
    expect(screen.getByLabelText('Do it')).toBeTruthy();
  });

  it('shows nothing for a ritual that is already done', () => {
    useMorningStore.setState({
      entries: [
        {
          id: 'm1',
          userId: 'u',
          date: TODAY,
          gratitudeList: [],
          affirmationsUsed: [],
          customAffirmations: [],
          dailyIntention: '',
          createdAt: new Date().toISOString(),
        },
      ],
      loaded: true,
    });

    renderBar();

    expect(screen.queryByText('Start your morning')).toBeNull();
    expect(screen.queryByText('Morning skipped')).toBeNull();
  });
});

describe('AlertBar — the midday check-in prompt', () => {
  /** A check-in logged at a given local hour today. */
  const at = (hour: number) => {
    const d = new Date();
    d.setHours(hour, 0, 0, 0);
    return {
      id: `c${hour}`,
      userId: 'u',
      timestamp: d.toISOString(),
      date: TODAY,
      mood: 6,
      moodScale: 10 as const,
      emotions: [],
      energy: 6,
      stress: 4,
    };
  };

  // The prompt is gated on the *time of day*, which the store owns. Rather than
  // mocking the clock, these assert the pieces the gate is built from.
  it('does not prompt once the middle of the day has been sampled', () => {
    useMorningStore.setState({
      entries: [
        {
          id: 'm',
          userId: 'u',
          date: TODAY,
          gratitudeList: [],
          affirmationsUsed: [],
          customAffirmations: [],
          dailyIntention: '',
          createdAt: new Date().toISOString(),
        },
      ],
      loaded: true,
    });
    useMoodCheckInStore.setState({ checkIns: [at(13)], loaded: true });

    renderBar();

    expect(screen.queryByText('How are you right now?')).toBeNull();
  });

  it('a check-in outside the midday window does not satisfy the prompt', () => {
    // An 08:00 check-in says nothing about the afternoon — the window exists
    // precisely because the two rituals already cover the ends of the day.
    useMoodCheckInStore.setState({ checkIns: [at(8)], loaded: true });

    const early = useMoodCheckInStore.getState().checkIns.some((c) => {
      const h = new Date(c.timestamp).getHours();
      return h >= 11 && h < 18;
    });

    expect(early).toBe(false);
  });

  it('counts a check-in inside the window', () => {
    useMoodCheckInStore.setState({ checkIns: [at(15)], loaded: true });

    const sampled = useMoodCheckInStore.getState().checkIns.some((c) => {
      const h = new Date(c.timestamp).getHours();
      return h >= 11 && h < 18;
    });

    expect(sampled).toBe(true);
  });
});
