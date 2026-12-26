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
import { useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useTodayStore } from '@/store/todayStore';
import { useUndoStore } from '@/store/undoStore';
import type { Habit, Routine, Task, UserProfile } from '@/types';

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

const habit = (name: string, targetPerPeriod: number): Habit =>
  ({
    id: name,
    userId: 'local',
    name,
    category: 'health',
    cadence: 'daily',
    targetPerPeriod,
    completedDates: [],
    active: true,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
  }) as unknown as Habit;

beforeEach(() => {
  mockNavigate.mockClear();
  useUndoStore.getState().dismiss();
  useAuthStore.setState({ profile: { displayName: 'Alex Smith' } as UserProfile });
  useHabitsStore.setState({ habits: [], loaded: true });
  useRoutinesStore.setState({ routines: [], loaded: true });
  useTasksStore.setState({ tasks: [], loaded: true });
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

  it('catches up on what is overdue, and takes you to what it leaves', () => {
    useTasksStore.setState({
      tasks: [
        mk('Return the jacket', { dueDate: '2026-12-08' }),
        mk('Pay rent', { dueDate: '2026-12-08', recurrence: 'monthly' }),
      ],
      loaded: true,
    });
    render(<DashboardScreen />);

    expect(screen.getByText('2 tasks overdue')).toBeTruthy();
    expect(screen.getByText('Move 1 to today?')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Catch up'));
    expect(useTasksStore.getState().tasks.map((t) => t.dueDate)).toEqual([TODAY, '2026-12-08']);

    // Skipping the rent would hide it for a month, so it is only shown.
    expect(screen.getByText('1 task is overdue')).toBeTruthy();
    expect(screen.queryByLabelText('Catch up')).toBeNull();
    fireEvent.press(screen.getByLabelText('View'));
    expect(mockNavigate).toHaveBeenCalledWith('Tabs', { screen: 'Tasks' });

    act(() => useUndoStore.getState().undo());
    expect(useTasksStore.getState().tasks.map((t) => t.dueDate)).toEqual([
      '2026-12-08',
      '2026-12-08',
    ]);
    expect(screen.getByLabelText('Catch up')).toBeTruthy();
  });

  it.each([
    [9, 'morning'],
    [13, 'midday'],
    [20, 'evening'],
  ])('at %i:00 asks for no check-in, and opens the %s one from Check in', (hour, slot) => {
    const before = new Date();
    jest.setSystemTime(new Date(`${TODAY}T${String(hour).padStart(2, '0')}:00:00`));
    useTodayStore.getState().refresh();
    render(<DashboardScreen />);

    // The quick action is the one place on the page that mentions it.
    expect(screen.queryAllByText(/check.?in/i)).toHaveLength(1);
    expect(screen.queryByText(/^How (are you|was today)|^Yesterday has nothing/)).toBeNull();
    fireEvent.press(screen.getByLabelText('Check in'));
    expect(mockNavigate).toHaveBeenCalledWith('StateCheckIn', { slot });

    jest.setSystemTime(before);
    act(() => useTodayStore.getState().refresh());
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

    // The row is gone, so the way back is offered.
    expect(useUndoStore.getState().entry?.message).toBe('Done “Pay rent”');
    act(() => useUndoStore.getState().undo());
    expect(useTasksStore.getState().tasks[0]!.completed).toBe(false);
    expect(screen.getByText('Pay rent')).toBeTruthy();
  });

  it('puts a repeating task back on the day it was due', () => {
    const due = mk('Water the ferns', { recurrence: 'weekly', dueDate: '2026-12-08' });
    useTasksStore.setState({ tasks: [due], loaded: true });
    render(<DashboardScreen />);

    fireEvent.press(screen.getByLabelText('Complete Water the ferns'));
    act(() => {
      jest.advanceTimersByTime(GRACE_MS + 50);
    });
    expect(useTasksStore.getState().tasks[0]!.dueDate).toBe('2026-12-15');
    act(() => useUndoStore.getState().undo());
    expect(useTasksStore.getState().tasks[0]).toMatchObject({
      dueDate: '2026-12-08',
      completionLog: [],
    });
  });

  it('offers Undo on the tick that finishes a habit', () => {
    useHabitsStore.setState({ habits: [habit('Drink water', 2)], loaded: true });
    render(<DashboardScreen />);
    const tick = () => {
      fireEvent.press(screen.getByLabelText(/^Drink water: /));
      act(() => {
        jest.advanceTimersByTime(GRACE_MS + 50);
      });
    };
    const done = () => useHabitsStore.getState().habits[0]!.completedDates.length;

    // Half way, its row and its ring are still there to take one off.
    tick();
    expect(done()).toBe(1);
    expect(useUndoStore.getState().entry).toBeNull();

    tick();
    expect(done()).toBe(2);
    expect(useUndoStore.getState().entry?.message).toBe('Done “Drink water”');
    act(() => useUndoStore.getState().undo());
    expect(done()).toBe(1);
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
