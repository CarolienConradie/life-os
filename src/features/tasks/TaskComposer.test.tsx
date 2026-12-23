jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { useTasksStore } from '@/store/tasksStore';
import type { Task } from '@/types';

import { TaskComposer } from './TaskComposer';

// Monday 19 October 2026.
beforeAll(() => {
  jest.useFakeTimers({
    now: new Date('2026-10-19T10:00:00'),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});
afterAll(() => {
  jest.useRealTimers();
});

const past: Task = {
  id: 'old',
  userId: 'u',
  title: 'Groceries',
  category: 'home',
  priority: 'none',
  recurrence: 'none',
  completed: true,
  completedAt: '2026-10-01T10:00:00.000Z',
  createdAt: '2026-10-01T08:00:00.000Z',
  updatedAt: '2026-10-01T08:00:00.000Z',
};

const title = () => screen.getByTestId('task-composer-title');
const save = () =>
  act(async () => {
    fireEvent.press(screen.getByTestId('task-composer-submit'));
  });

describe('the task form', () => {
  beforeEach(() => useTasksStore.setState({ tasks: [past], loaded: true }));

  it('opens on what, when and which list, and folds the rest away', () => {
    render(<TaskComposer visible onClose={jest.fn()} />);
    expect(screen.getByText('When')).toBeTruthy();
    expect(screen.getByText('List')).toBeTruthy();
    // The day after tomorrow goes by its name.
    expect(screen.getByText('Wednesday')).toBeTruthy();
    expect(screen.queryByLabelText('Repeat: Never')).toBeNull();

    fireEvent.press(screen.getByLabelText('More options'));
    for (const line of [
      'Time: Any time',
      'Repeat: Never',
      'Reminder: None',
      'Notes: None',
      'Steps: None',
      'How long it takes: Not set',
      'Tags: None',
    ]) {
      expect(screen.getByLabelText(line)).toBeTruthy();
    }
  });

  it('opens one option at a time, and says what it was set to', async () => {
    render(<TaskComposer visible onClose={jest.fn()} />);
    fireEvent.changeText(title(), 'Dentist');
    fireEvent.press(screen.getByLabelText('More options'));
    fireEvent.press(screen.getByLabelText('Time: Any time'));
    fireEvent.press(screen.getByText('Morning'));
    expect(screen.getByLabelText('Time: Morning')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Repeat: Never'));
    expect(screen.queryByText('Afternoon')).toBeNull();
    await save();
    await waitFor(() => expect(useTasksStore.getState().tasks).toHaveLength(2));
    expect(useTasksStore.getState().tasks.find((t) => t.title === 'Dentist')).toMatchObject({
      dueTime: 'morning',
      recurrence: 'none',
    });
  });

  it('shows the options when the task already has one set', () => {
    const task = { ...past, description: 'Bags' };
    useTasksStore.setState({ tasks: [task], loaded: true });
    render(<TaskComposer visible task={task} onClose={jest.fn()} />);
    expect(screen.getByLabelText('Notes: Bags')).toBeTruthy();
  });

  it('files a task added before in the list it was in', async () => {
    render(<TaskComposer visible onClose={jest.fn()} />);
    fireEvent.changeText(title(), 'gro');
    fireEvent.press(screen.getByLabelText(/^Use “Groceries”/));
    expect(screen.queryByLabelText(/^Use “/)).toBeNull();
    await save();
    await waitFor(() => expect(useTasksStore.getState().tasks).toHaveLength(2));
    expect(useTasksStore.getState().tasks.find((t) => t.id !== 'old')).toMatchObject({
      title: 'Groceries',
      category: 'home',
    });
  });

  it('offers nothing while an existing task is being edited', () => {
    render(<TaskComposer visible task={{ ...past, id: 'x', title: 'Gro' }} onClose={jest.fn()} />);
    expect(screen.queryByLabelText(/^Use “/)).toBeNull();
  });
});
