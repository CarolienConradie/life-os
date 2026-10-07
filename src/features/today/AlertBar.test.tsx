jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

// Each ritual prompt is gated on the time of day, so the clock has to be an
// input to the test rather than whatever hour the suite happens to run at.
// Before this, a suite run after 11:00 would have disagreed with one run at
// 09:00 about whether the morning prompt should be on screen.
// The `mock` prefix is what lets jest's factory close over it.
let mockSlot: 'morning' | 'midday' | 'afternoon' | 'evening' | 'night' = 'morning';
jest.mock('@/store/todayStore', () => ({
  ...jest.requireActual('@/store/todayStore'),
  useTimeOfDay: () => mockSlot,
}));

import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { useAppDayStore } from '@/store/appDayStore';
import { useDailyStateStore } from '@/store/dailyStateStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRitualSkipStore } from '@/store/ritualSkipStore';
import { useTasksStore } from '@/store/tasksStore';
import type { Task } from '@/types';
import { addDays, todayISO } from '@/utils';

import { AlertBar } from './AlertBar';

const TODAY = todayISO();
const YESTERDAY = addDays(TODAY, -1);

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

/** A recorded morning check-in for today — what the morning prompt reads. */
function morningState() {
  return {
    id: 's1',
    userId: 'u',
    eventDate: TODAY,
    slot: 'morning' as const,
    recordedAt: new Date().toISOString(),
    source: 'manual' as const,
    mood: 7,
    energy: 6,
    stress: null,
    anxiety: null,
    connection: null,
    motivation: null,
    sleepQuality: null,
    restedness: null,
    loneliness: null,
    lifeSatisfaction: null,
    selfEfficacy: null,
    selfTrust: null,
    agency: null,
    meaning: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function renderBar(props: Partial<React.ComponentProps<typeof AlertBar>> = {}) {
  return render(
    <AlertBar
      today={TODAY}
      onViewTasks={jest.fn()}
      onViewMorning={jest.fn()}
      onViewReflection={jest.fn()}
      onViewCheckIn={jest.fn()}
      onSkipRitual={jest.fn()}
      onUnskipRitual={jest.fn()}
      onViewDay={jest.fn()}
      onCloseDay={jest.fn()}
      {...props}
    />,
  );
}

beforeEach(() => {
  mockSlot = 'morning';
  useTasksStore.setState({ tasks: [], loaded: true });
  useMorningStore.setState({ entries: [], loaded: true });
  useReflectionStore.setState({ reflections: [], loaded: true });
  useRitualSkipStore.setState({ skips: {}, loaded: true });
  useMoodCheckInStore.setState({ checkIns: [], loaded: true });
  useDailyStateStore.setState({ entries: [], loaded: true });
  // Yesterday accounted for by default, so the row under test is the only one
  // on screen. The suite that cares about it says otherwise explicitly.
  useAppDayStore.setState({
    days: { [YESTERDAY]: { date: YESTERDAY, closedAt: new Date().toISOString() } },
    loaded: true,
  });
});

describe('AlertBar — the ritual slot is independent of the task slot', () => {
  it('shows the morning prompt when nothing is overdue', () => {
    renderBar();
    expect(screen.getByText('How are you this morning?')).toBeTruthy();
  });

  it('shows BOTH an overdue alert and the morning prompt', () => {
    // The regression: these used to share one if/else chain, so a single
    // overdue task hid the ritual prompt for the whole day — and because the
    // task dismissal resets daily, a long-overdue task suppressed it every day.
    useTasksStore.setState({ tasks: [overdueTask()], loaded: true });

    renderBar();

    expect(screen.getByText('1 task is overdue')).toBeTruthy();
    expect(screen.getByText('How are you this morning?')).toBeTruthy();
  });

  it('retires the morning prompt once it is no longer morning', () => {
    // Past 11:00 the greeting says "Good afternoon"; a bar still asking you to
    // start your morning is a reproach for a window that has closed. The ritual
    // stays reachable from the Morning quick action.
    mockSlot = 'afternoon';

    renderBar();

    expect(screen.queryByText('How are you this morning?')).toBeNull();
  });

  it('offers the midday check-in even when the morning was never done', () => {
    // The morning used to gate the whole chain: a day you did not open before
    // lunch showed "Start your morning" until midnight and never once offered
    // the check-in.
    mockSlot = 'afternoon';

    renderBar();

    expect(screen.getByText('How are you right now?')).toBeTruthy();
  });

  it('retires the morning recovery row with the morning too', () => {
    mockSlot = 'afternoon';
    useRitualSkipStore.setState({ skips: { [TODAY]: ['morning'] }, loaded: true });

    renderBar();

    expect(screen.queryByText('Morning skipped')).toBeNull();
  });
});

describe('AlertBar — a skip is recoverable', () => {
  it('replaces the prompt with a recovery row rather than vanishing', () => {
    useRitualSkipStore.setState({ skips: { [TODAY]: ['morning'] }, loaded: true });

    renderBar();

    expect(screen.queryByText('How are you this morning?')).toBeNull();
    expect(screen.getByText('Morning skipped')).toBeTruthy();
    expect(screen.getByLabelText('Do it')).toBeTruthy();
  });

  it('shows nothing once the check-in is recorded', () => {
    // Recorded state, not a written page: the prompt is the check-in now, and
    // writing gratitude is neither what satisfies it nor what it asks for.
    useDailyStateStore.setState({ entries: [morningState()], loaded: true });

    renderBar();

    expect(screen.queryByText('How are you this morning?')).toBeNull();
    expect(screen.queryByText('Morning skipped')).toBeNull();
  });
});

describe('AlertBar — the midday check-in prompt', () => {
  /** A recorded check-in for today in the given slot. */
  const stateIn = (slot: 'morning' | 'midday' | 'evening') => {
    // Pinned to 07:20 so the reading is old enough not to trip the "you just
    // told me" grace, whatever hour the suite happens to run at.
    const early = new Date();
    early.setHours(7, 20, 0, 0);
    return {
      ...morningState(),
      id: `s-${slot}`,
      slot,
      recordedAt: early.toISOString(),
    };
  };

  /** A mood check-in logged at a given local hour today. */
  const mood = (hour: number) => {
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

  it('prompts through the middle of the day when the slot is unrecorded', () => {
    mockSlot = 'afternoon';
    useDailyStateStore.setState({ entries: [stateIn('morning')], loaded: true });

    renderBar();

    expect(screen.getByText('How are you right now?')).toBeTruthy();
  });

  it('stops once the midday slot itself is recorded', () => {
    mockSlot = 'afternoon';
    useDailyStateStore.setState({
      entries: [stateIn('morning'), stateIn('midday')],
      loaded: true,
    });

    renderBar();

    expect(screen.queryByText('How are you right now?')).toBeNull();
  });

  it('is not satisfied by a mood logged at lunchtime', () => {
    // Deliberate reversal. This prompt used to be answered by any mood
    // check-in falling between 11:00 and 18:00 — a different table from the one
    // its own button writes to. So answering the prompt did not reliably
    // dismiss it, and a mood logged for an unrelated reason did.
    mockSlot = 'afternoon';
    useDailyStateStore.setState({ entries: [stateIn('morning')], loaded: true });
    useMoodCheckInStore.setState({ checkIns: [mood(13)], loaded: true });

    renderBar();

    expect(screen.getByText('How are you right now?')).toBeTruthy();
  });

  it('is answered by a check-in taken just before the window opened', () => {
    // 10:55 is five minutes early, and midday asks nothing that reading did
    // not already ask — so being prompted again at 11:05 is the app failing to
    // notice you had just told it.
    mockSlot = 'afternoon';
    const early = new Date();
    early.setHours(10, 55, 0, 0);
    useDailyStateStore.setState({
      entries: [{ ...stateIn('morning'), recordedAt: early.toISOString() }],
      loaded: true,
    });

    renderBar();

    expect(screen.queryByText('How are you right now?')).toBeNull();
  });

  it('still prompts when the last reading was hours ago', () => {
    mockSlot = 'afternoon';
    const early = new Date();
    early.setHours(7, 20, 0, 0);
    useDailyStateStore.setState({
      entries: [{ ...stateIn('morning'), recordedAt: early.toISOString() }],
      loaded: true,
    });

    renderBar();

    expect(screen.getByText('How are you right now?')).toBeTruthy();
  });

  it('is not satisfied by the morning or evening slot', () => {
    // The middle of the day is the part the two bookends cannot see; that is
    // the whole reason this prompt exists.
    mockSlot = 'afternoon';
    useDailyStateStore.setState({
      entries: [stateIn('morning'), stateIn('evening')],
      loaded: true,
    });

    renderBar();

    expect(screen.getByText('How are you right now?')).toBeTruthy();
  });
});

describe('AlertBar — yesterday, unaccounted for', () => {
  /** Yesterday with nothing recorded and no closing: the ambiguous day. */
  function blankYesterday() {
    useAppDayStore.setState({ days: {}, loaded: true });
  }

  it('offers to fill the day in or record that there was nothing', () => {
    blankYesterday();
    renderBar();
    expect(screen.getByText('Yesterday has nothing in it')).toBeTruthy();
    expect(screen.getByLabelText('Fill in')).toBeTruthy();
    expect(screen.getByLabelText('Nothing to log')).toBeTruthy();
  });

  it('spells the recording action out rather than drawing it as a ✕', () => {
    // Both answers write something down. A bare ✕ reads as "clear this row",
    // which would have people recording yesterday while tidying the bar.
    blankYesterday();
    renderBar();
    expect(screen.getByText('Nothing to log')).toBeTruthy();
  });

  it('records the day as closed rather than only dismissing the row', () => {
    blankYesterday();
    const onCloseDay = jest.fn();
    renderBar({ onCloseDay });
    fireEvent.press(screen.getByLabelText('Nothing to log'));
    expect(onCloseDay).toHaveBeenCalledWith(YESTERDAY);
  });

  it('opens the day it is actually about, not today', () => {
    blankYesterday();
    const onViewDay = jest.fn();
    renderBar({ onViewDay });
    fireEvent.press(screen.getByLabelText('Fill in'));
    expect(onViewDay).toHaveBeenCalledWith(YESTERDAY);
  });

  it('says nothing once the day has been closed', () => {
    renderBar(); // the default fixture closes yesterday
    expect(screen.queryByText('Yesterday has nothing in it')).toBeNull();
  });

  it('says nothing when the day already carries a check-in', () => {
    blankYesterday();
    useDailyStateStore.setState({
      entries: [{ ...morningState(), id: 's-y', eventDate: YESTERDAY }],
      loaded: true,
    });
    renderBar();
    expect(screen.queryByText('Yesterday has nothing in it')).toBeNull();
  });

  it('says nothing when the day carries only a mood check-in', () => {
    blankYesterday();
    useMoodCheckInStore.setState({
      checkIns: [
        {
          id: 'm-y',
          userId: 'u',
          date: YESTERDAY,
          timestamp: new Date().toISOString(),
          mood: 7,
          moodScale: 10,
          emotions: [],
          energy: null,
          stress: null,
        },
      ],
      loaded: true,
    } as unknown as Parameters<typeof useMoodCheckInStore.setState>[0]);
    renderBar();
    expect(screen.queryByText('Yesterday has nothing in it')).toBeNull();
  });

  it('survives a dismissed ritual row, which is a different slot', () => {
    // Both rows are quiet, and dismissing the ritual recovery row used to hide
    // every quiet row on the bar.
    blankYesterday();
    useRitualSkipStore.setState({ skips: { [TODAY]: ['morning'] }, loaded: true });
    renderBar();
    fireEvent.press(screen.getByLabelText('Leave it'));
    expect(screen.getByText('Yesterday has nothing in it')).toBeTruthy();
  });
});
