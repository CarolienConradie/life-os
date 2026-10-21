jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, canGoBack: () => true }),
}));

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { useTodayStore } from '@/store/todayStore';
import { useUndoStore } from '@/store/undoStore';
import type { Task } from '@/types';

import { WeeklyReviewScreen } from './WeeklyReviewScreen';

const TODAY = '2026-10-19'; // a Monday

beforeAll(() => {
  jest.useFakeTimers({
    now: new Date(`${TODAY}T08:00:00`),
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
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
    ...over,
  }) as Task;

describe('the weekly review', () => {
  it('goes through overdue one at a time, then the rest, and records the review', async () => {
    useRoutinesStore.setState({ routines: [] });
    useSettingsStore.setState({ lastWeeklyReviewAt: undefined });
    useTasksStore.setState({
      tasks: [
        mk('Return the jacket', { dueDate: '2026-10-12' }),
        mk('Call the bank', { dueDate: '2026-10-16' }),
        mk('Frame the photos'),
        mk('Write to Ana', {
          dueDate: '2026-10-16',
          completed: true,
          completedAt: '2026-10-16T12:00:00',
        }),
      ],
      loaded: true,
    });
    render(<WeeklyReviewScreen />);

    // 1 — overdue, oldest first.
    expect(screen.getByText('1 of 2 — one at a time.')).toBeTruthy();
    expect(screen.getByText('Return the jacket')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Do today'));
    await waitFor(() =>
      expect(useUndoStore.getState().entry?.message).toBe('Moved “Return the jacket” to today'),
    );
    expect(useTasksStore.getState().tasks.find((t) => t.id === 'Return the jacket')!.dueDate).toBe(
      TODAY,
    );
    expect(screen.getByText('Call the bank')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Leave it'));
    expect(screen.getByText('That’s all 2 of them.')).toBeTruthy();

    // 2 — slipping: nothing here.
    fireEvent.press(screen.getByText('Next'));
    expect(screen.getByText('Nothing slipping — every task is where you left it.')).toBeTruthy();

    // 3 — the week ahead: seven days, today first.
    fireEvent.press(screen.getByText('Next'));
    expect(screen.getByText('Today')).toBeTruthy();
    fireEvent.press(screen.getByLabelText(/^Today: /));
    expect(mockNavigate).toHaveBeenCalledWith('Tabs', {
      screen: 'Timeline',
      params: { date: TODAY },
    });

    // 4 — the sweep.
    fireEvent.press(screen.getByText('Next'));
    expect(screen.getByText('Frame the photos')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Park Frame the photos in Someday'));
    await waitFor(() =>
      expect(useTasksStore.getState().tasks.find((t) => t.id === 'Frame the photos')!.someday).toBe(
        true,
      ),
    );

    // 5 — what got done: a count and the list.
    fireEvent.press(screen.getByText('Next'));
    expect(screen.getByText('1 thing done this week')).toBeTruthy();
    expect(screen.getByText('Write to Ana')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByText('Finish'));
    });
    expect(useSettingsStore.getState().lastWeeklyReviewAt).toBe(TODAY);
    expect(mockGoBack).toHaveBeenCalled();
  });
});
