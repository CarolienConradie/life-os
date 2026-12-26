jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { useDailyStateStore } from '@/store/dailyStateStore';
import { useTasksStore } from '@/store/tasksStore';
import type { Task } from '@/types';
import { addDays, todayISO } from '@/utils';

import { OverdueBar } from './OverdueBar';

const TODAY = todayISO();

const task = (over: Partial<Task> = {}): Task =>
  ({
    id: 'jacket',
    userId: 'u',
    title: 'Return the jacket',
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    dueDate: addDays(TODAY, -3),
    completed: false,
    completedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...over,
  }) as Task;

const bar = (today = TODAY) => <OverdueBar today={today} onViewTasks={jest.fn()} />;

beforeEach(() => {
  useTasksStore.setState({ tasks: [], loaded: true });
  useDailyStateStore.setState({ entries: [], loaded: true });
});

describe('OverdueBar', () => {
  it('says nothing when nothing is overdue, check-in or not', () => {
    useTasksStore.setState({ tasks: [task({ dueDate: TODAY })] });
    render(bar());
    expect(screen.toJSON()).toBeNull();
  });

  it('stays dismissed for the day, and is back the next', () => {
    useTasksStore.setState({ tasks: [task()] });
    const { rerender } = render(bar());
    fireEvent.press(screen.getByLabelText('Dismiss'));
    expect(screen.queryByText('1 task is overdue')).toBeNull();

    rerender(bar(addDays(TODAY, 1)));
    expect(screen.getByText('1 task is overdue')).toBeTruthy();
  });
});
