jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));
jest.mock('@/hooks/useCompletionFeedback', () => ({
  useCompletionFeedback: () => ({ fire: jest.fn() }),
}));

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { GRACE_MS } from '@/hooks/useCompletionGrace';
import { useAuthStore } from '@/store/authStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useRitualSkipStore } from '@/store/ritualSkipStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useTodayStore } from '@/store/todayStore';
import type { Routine, Task, UserProfile } from '@/types';

import { DashboardScreen } from './DashboardScreen';

const TODAY = '2026-12-10';

beforeAll(() => {
  jest.useFakeTimers({
    now: new Date(`${TODAY}T10:00:00`),
    doNotFake: ['nextTick', 'setImmediate'],
  });
  useTodayStore.getState().refresh();
});
afterAll(() => {
  jest.useRealTimers();
});

const mk = (id: string, over: Partial<Task> = {}): Task =>
  ({
    id,
    userId: 'local',
    title: id,
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
    ...over,
  }) as Task;

const routine = (name: string): Routine =>
  ({
    id: name,
    userId: 'local',
    name,
    type: 'morning',
    days: [],
    steps: [{ id: `${name}-1`, title: 'Drink water' }],
    completedStepIds: [],
    active: true,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
  }) as unknown as Routine;

beforeEach(() => {
  mockNavigate.mockClear();
  useAuthStore.setState({ profile: { displayName: 'Alex Smith' } as UserProfile });
  useHabitsStore.setState({ habits: [], loaded: true });
  useRoutinesStore.setState({ routines: [], loaded: true });
  useTasksStore.setState({ tasks: [], loaded: true });
  // The morning check-in is a row in Up next until it is done or skipped.
  useRitualSkipStore.setState({ skips: { [TODAY]: ['morning'] } });
});

describe('the Today screen', () => {
  it('greets by first name and opens the profile', () => {
    render(<DashboardScreen />);
    expect(screen.getByText(/, Alex\.$/)).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Open profile'));
    expect(mockNavigate).toHaveBeenCalledWith('Profile');
  });

  it.each([
    ['the + in its corner', 0],
    ['Add task under Quick actions', 1],
  ])('adds a task from %s', async (_, at) => {
    render(<DashboardScreen />);
    fireEvent.press(screen.getAllByLabelText('Add task')[at]!);
    fireEvent.changeText(screen.getByTestId('task-composer-title'), 'Water the plants');
    fireEvent.press(screen.getByTestId('task-composer-submit'));

    await waitFor(() =>
      expect(useTasksStore.getState().tasks.map((t) => t.title)).toEqual(['Water the plants']),
    );
  });

  it('says how many tasks are overdue and takes you to them', () => {
    useTasksStore.setState({
      tasks: [mk('Return the jacket', { dueDate: '2026-12-08' })],
      loaded: true,
    });
    render(<DashboardScreen />);

    expect(screen.getByText('1 task is overdue')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('View'));
    expect(mockNavigate).toHaveBeenCalledWith('Tabs', { screen: 'Tasks' });
  });

  it('completes a task once the check has played', () => {
    useTasksStore.setState({ tasks: [mk('Pay rent', { dueDate: TODAY })], loaded: true });
    render(<DashboardScreen />);

    // Once on the page: a list per kind used to repeat it under Up next.
    fireEvent.press(screen.getByLabelText('Complete Pay rent'));
    // The row waits for the check animation before the store removes it.
    expect(useTasksStore.getState().tasks[0]!.completed).toBe(false);
    act(() => {
      jest.advanceTimersByTime(GRACE_MS + 50);
    });
    expect(useTasksStore.getState().tasks[0]!.completed).toBe(true);
    expect(screen.queryByText('Pay rent')).toBeNull();
    expect(screen.getByText("You're all caught up")).toBeTruthy();
  });

  it('does not say the day is clear before it has been read', () => {
    useHabitsStore.setState({ loaded: false });
    render(<DashboardScreen />);
    expect(screen.queryByText("You're all caught up")).toBeNull();

    act(() => useHabitsStore.setState({ loaded: true }));
    expect(screen.getByText("You're all caught up")).toBeTruthy();
  });

  it('swaps or skips a routine from its row', () => {
    const wake = routine('Wake up');
    useRoutinesStore.setState({ routines: [wake, routine('Short one')], loaded: true });
    render(<DashboardScreen />);

    fireEvent.press(screen.getByLabelText('Run something else instead of Wake up'));
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Short one')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Skip today'));

    expect(useRoutinesStore.getState().routines[0]!.skippedDates).toEqual([TODAY]);
    expect(screen.queryByLabelText('Run something else instead of Wake up')).toBeNull();
  });
});
