jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { useTasksStore } from '@/store/tasksStore';
import type { Task } from '@/types';
import { todayISO } from '@/utils';

import { PlanDaySheet } from './PlanDaySheet';

function mk(id: string, over: Partial<Task> = {}): Task {
  return {
    id,
    userId: 'u',
    title: id,
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
    ...over,
  } as Task;
}

describe('PlanDaySheet', () => {
  it('plans a task for today on a tap, and leaves its due date alone', () => {
    useTasksStore.setState({ tasks: [mk('Frame the photos')], loaded: true });
    render(<PlanDaySheet visible onClose={jest.fn()} />);
    expect(screen.getByText('Anytime')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Frame the photos, No date'));
    const [task] = useTasksStore.getState().tasks;
    expect(task!.plannedOn).toBe(todayISO());
    expect(task!.dueDate).toBeUndefined();
  });

  it('says so when there is nothing to plan', () => {
    useTasksStore.setState({ tasks: [], loaded: true });
    render(<PlanDaySheet visible onClose={jest.fn()} />);
    expect(screen.getByText(/Nothing waiting to be planned/)).toBeTruthy();
  });
});
