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
import type { Task, UserProfile } from '@/types';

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

beforeEach(() => {
  mockNavigate.mockClear();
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

  it('adds a task from the capture line at the top', async () => {
    render(<DashboardScreen />);
    // The quick-actions card has an "Add a task" button too; this is the line.
    const input = screen.getByPlaceholderText('Add a task, like “call Sam tomorrow 9am”');
    fireEvent.changeText(input, 'Water the plants');
    fireEvent(input, 'submitEditing');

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

    // A task due today is in the agenda and under Up next; both tick it the same way.
    const checks = screen.getAllByLabelText('Complete Pay rent');
    expect(checks).toHaveLength(2);
    fireEvent.press(checks[0]!);
    // The row waits for the check animation before the store removes it.
    expect(useTasksStore.getState().tasks[0]!.completed).toBe(false);
    act(() => {
      jest.advanceTimersByTime(GRACE_MS + 50);
    });
    expect(useTasksStore.getState().tasks[0]!.completed).toBe(true);
  });
});
