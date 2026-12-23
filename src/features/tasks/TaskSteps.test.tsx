jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { useTasksStore } from '@/store/tasksStore';
import { useTodayStore } from '@/store/todayStore';
import { useUndoStore } from '@/store/undoStore';
import type { Task } from '@/types';

import { TaskPage } from './TaskPage';
import { TaskRow } from './TaskRow';

const TODAY = '2026-10-20';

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
beforeEach(() => {
  useUndoStore.getState().dismiss();
});

const mk = (over: Partial<Task> = {}): Task =>
  ({
    id: 't',
    userId: 'u',
    title: 'Plan the weekend away',
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    dueDate: '2026-10-23',
    completed: false,
    completedAt: null,
    createdAt: '2026-10-17T08:00:00.000Z',
    updatedAt: '2026-10-17T08:00:00.000Z',
    steps: [
      { id: 'a', title: 'Book the cabin', doneOn: TODAY },
      { id: 'b', title: 'Ask about the dog' },
    ],
    ...over,
  }) as Task;

/** The row, re-read from the store as the screens do. */
function Row({ onToggle }: { onToggle: () => void }) {
  const task = useTasksStore((s) => s.tasks[0]!);
  return <TaskRow task={task} onToggle={onToggle} />;
}

describe('steps on the row', () => {
  it('opens out in place, ticks there, and offers — never forces — the finish', () => {
    const onToggle = jest.fn();
    useTasksStore.setState({ tasks: [mk()], loaded: true });
    render(<Row onToggle={onToggle} />);
    expect(screen.queryByText('Ask about the dog')).toBeNull();

    fireEvent.press(screen.getByLabelText('Show steps, 1 of 2 done'));
    expect(screen.getByText('Ask about the dog')).toBeTruthy();
    expect(screen.queryByText('All steps done')).toBeNull();

    fireEvent.press(screen.getByLabelText('Step: Ask about the dog'));
    expect(screen.getByText('2/2')).toBeTruthy();
    expect(screen.getByText('All steps done')).toBeTruthy();
    expect(useTasksStore.getState().tasks[0]!.completed).toBe(false);
    expect(onToggle).not.toHaveBeenCalled();

    fireEvent.press(screen.getByLabelText('Finish Plan the weekend away'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('starts a repeat’s next occurrence fresh', () => {
    useTasksStore.setState({
      tasks: [
        mk({
          recurrence: 'weekly',
          dueDate: '2026-10-27',
          steps: [{ id: 'a', title: 'Book the cabin', doneOn: TODAY }],
        }),
      ],
      loaded: true,
    });
    render(<Row onToggle={jest.fn()} />);
    expect(screen.getByLabelText('Show steps, 0 of 1 done')).toBeTruthy();
  });

  it('shows no steps on a settled row', () => {
    useTasksStore.setState({
      tasks: [mk({ completed: true, completedAt: new Date().toISOString() })],
      loaded: true,
    });
    render(<Row onToggle={jest.fn()} />);
    expect(screen.queryByLabelText(/steps/)).toBeNull();
  });
});

describe('steps on the page', () => {
  it('adds a step, and makes one a task of its own with an undo', async () => {
    useTasksStore.setState({ tasks: [mk()], loaded: true });
    render(<TaskPage visible taskId="t" onClose={jest.fn()} />);
    expect(screen.getByText('1 of 2')).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText('Add a step'), 'Pack snacks');
    fireEvent(screen.getByLabelText('Add a step'), 'submitEditing');
    expect(screen.getByText('Pack snacks')).toBeTruthy();
    expect(screen.getByText('1 of 3')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Make “Pack snacks” a task of its own'));
    await waitFor(() =>
      expect(useUndoStore.getState().entry?.message).toBe('Made “Pack snacks” a task of its own'),
    );
    expect(useTasksStore.getState().tasks.some((t) => t.title === 'Pack snacks')).toBe(true);
    expect(screen.queryByText('Pack snacks')).toBeNull();
  });

  it('finishes a repeat for the occurrence its steps were for', async () => {
    useTasksStore.setState({
      tasks: [
        mk({
          title: 'Meal plan',
          recurrence: 'weekly',
          dueDate: TODAY,
          steps: [{ id: 'a', title: 'Pick dinners', doneOn: TODAY }],
        }),
      ],
      loaded: true,
    });
    render(<TaskPage visible taskId="t" onClose={jest.fn()} />);
    expect(screen.getByText('1 of 1 · today')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Finish Meal plan'));
    await waitFor(() => expect(useUndoStore.getState().entry?.message).toBe('Done “Meal plan”'));
    const [t] = useTasksStore.getState().tasks;
    expect(t!.completionLog?.find((e) => e.date === TODAY)?.status).toBe('completed');
  });
});
