jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { useTasksStore } from '@/store/tasksStore';
import { useTodayStore } from '@/store/todayStore';
import { useUndoStore } from '@/store/undoStore';
import type { Task } from '@/types';

import { TaskComposer } from './TaskComposer';
import { TaskPage } from './TaskPage';

const TODAY = '2026-10-21';

// Wednesday 21 October 2026, 16:10.
beforeAll(() => {
  jest.useFakeTimers({
    now: new Date(`${TODAY}T16:10:00`),
    doNotFake: ['nextTick', 'setImmediate'],
  });
  useTodayStore.getState().refresh();
});
afterAll(() => {
  jest.useRealTimers();
});
beforeEach(() => {
  useUndoStore.getState().dismiss();
});

const mk = (over: Partial<Task> = {}): Task =>
  ({
    id: 't',
    userId: 'local',
    title: 'Dentist',
    category: 'health',
    priority: 'none',
    recurrence: 'none',
    dueDate: '2026-10-22',
    dueTime: '10:00',
    reminderEnabled: true,
    completed: false,
    completedAt: null,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
    ...over,
  }) as Task;

const save = async () => {
  await act(async () => {
    fireEvent.press(screen.getByTestId('task-composer-submit'));
  });
};

describe('reminders in the form', () => {
  it('saves a lead time and the day before as a list', async () => {
    useTasksStore.setState({ tasks: [mk()], loaded: true });
    render(<TaskComposer visible task={useTasksStore.getState().tasks[0]!} onClose={jest.fn()} />);
    fireEvent.press(screen.getByLabelText('Reminder: At the time'));
    fireEvent.press(screen.getByText('30 min before'));
    fireEvent.press(screen.getByText('The day before'));
    await save();
    await waitFor(() => expect(useTasksStore.getState().tasks[0]!.reminders).toBeDefined());
    expect(useTasksStore.getState().tasks[0]).toMatchObject({
      reminderEnabled: true,
      reminders: [
        { kind: 'before', minutes: 30 },
        { kind: 'before', minutes: 0 },
        { kind: 'dayBefore', at: '18:00' },
      ],
    });
  });

  it('writes no list for a task whose reminder is still just at the time', async () => {
    useTasksStore.setState({ tasks: [mk()], loaded: true });
    render(<TaskComposer visible task={useTasksStore.getState().tasks[0]!} onClose={jest.fn()} />);
    fireEvent.changeText(screen.getByTestId('task-composer-title'), 'Dentist, 10am');
    await save();
    await waitFor(() => expect(useTasksStore.getState().tasks[0]!.title).toBe('Dentist, 10am'));
    expect(useTasksStore.getState().tasks[0]!.reminders).toBeUndefined();
    expect(useTasksStore.getState().tasks[0]!.reminderEnabled).toBe(true);
  });

  it('turns them all off, back to no reminder', async () => {
    useTasksStore.setState({ tasks: [mk()], loaded: true });
    render(<TaskComposer visible task={useTasksStore.getState().tasks[0]!} onClose={jest.fn()} />);
    fireEvent.press(screen.getByLabelText('Reminder: At the time'));
    fireEvent.press(screen.getAllByText('At the time').at(-1)!);
    await save();
    await waitFor(() => expect(useTasksStore.getState().tasks[0]!.reminderEnabled).toBe(false));
  });

  it('asks for a date before anything else', () => {
    useTasksStore.setState({ tasks: [mk({ dueDate: undefined })], loaded: true });
    render(<TaskComposer visible task={useTasksStore.getState().tasks[0]!} onClose={jest.fn()} />);
    fireEvent.press(screen.getByLabelText(/^Reminder: /));
    expect(screen.getByText('Give it a date to be reminded.')).toBeTruthy();
  });
});

describe('remind me again, from a reminder', () => {
  it('snoozes until tonight, says so, and the toast takes it back', async () => {
    useTasksStore.setState({ tasks: [mk({ dueDate: TODAY, dueTime: '15:00' })], loaded: true });
    render(<TaskPage visible taskId="t" fromReminder onClose={jest.fn()} />);
    fireEvent.press(screen.getByLabelText('Remind me again: Tonight, 7:00 PM'));
    await waitFor(() =>
      expect(useUndoStore.getState().entry?.message).toBe('I’ll remind you tonight at 7:00 PM'),
    );
    const t = useTasksStore.getState().tasks[0]!;
    expect(t.reminders).toEqual([
      { kind: 'before', minutes: 0 },
      { kind: 'once', at: new Date(`${TODAY}T19:00:00`).toISOString() },
    ]);
    expect(screen.getByText('Reminding you again today at 7:00 PM')).toBeTruthy();
    useUndoStore.getState().undo();
    await waitFor(() => expect(useTasksStore.getState().tasks[0]!.reminders).toBeUndefined());
    expect(screen.getByLabelText('Remind me again: In 1 hour')).toBeTruthy();
  });

  it('isn’t offered when not opened from a reminder, or once it’s done', () => {
    useTasksStore.setState({ tasks: [mk()], loaded: true });
    const { unmount } = render(<TaskPage visible taskId="t" onClose={jest.fn()} />);
    expect(screen.queryByText('Remind me again')).toBeNull();
    unmount();
    useTasksStore.setState({
      tasks: [mk({ completed: true, completedAt: new Date().toISOString() })],
      loaded: true,
    });
    render(<TaskPage visible taskId="t" fromReminder onClose={jest.fn()} />);
    expect(screen.queryByText('Remind me again')).toBeNull();
  });
});
