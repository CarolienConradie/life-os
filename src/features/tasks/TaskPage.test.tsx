jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Linking } from 'react-native';

import { useTasksStore } from '@/store/tasksStore';
import { useTodayStore } from '@/store/todayStore';
import { useUndoStore } from '@/store/undoStore';
import type { Task } from '@/types';

import { TaskPage } from './TaskPage';

const TODAY = '2026-10-20';

// Tuesday 20 October 2026: the page's days are said relative to today.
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

function mk(over: Partial<Task> = {}): Task {
  return {
    id: 't',
    userId: 'u',
    title: 'Book the plumber',
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: '2026-10-17T08:00:00.000Z',
    updatedAt: '2026-10-17T08:00:00.000Z',
    ...over,
  } as Task;
}

beforeEach(() => {
  useUndoStore.getState().dismiss();
});

describe('TaskPage', () => {
  it('opens a link in the notes', () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    useTasksStore.setState({
      tasks: [mk({ description: 'Quote: https://example.com/quote. Call after 9.' })],
      loaded: true,
    });
    render(<TaskPage visible taskId="t" onClose={jest.fn()} />);
    fireEvent.press(screen.getByRole('link'));
    expect(open).toHaveBeenCalledWith('https://example.com/quote');
  });

  it('plans a one-off for today and parks it, each with an undo', async () => {
    useTasksStore.setState({ tasks: [mk()], loaded: true });
    render(<TaskPage visible taskId="t" onClose={jest.fn()} />);
    expect(screen.queryByText('Skip…')).toBeNull();

    fireEvent.press(screen.getByLabelText('Plan for today'));
    expect(useTasksStore.getState().tasks[0]!.plannedOn).toBe(TODAY);
    expect(screen.getByText('Planned for today')).toBeTruthy();
    expect(screen.getByLabelText('Take it off today')).toBeTruthy();
    await waitFor(() =>
      expect(useUndoStore.getState().entry?.message).toBe('Planned “Book the plumber” for today'),
    );

    fireEvent.press(screen.getByLabelText('Move to Someday'));
    expect(useTasksStore.getState().tasks[0]!.someday).toBe(true);
    expect(screen.getByText('In Someday')).toBeTruthy();
    await waitFor(() =>
      expect(useUndoStore.getState().entry?.message).toBe('Moved “Book the plumber” to Someday'),
    );
    useUndoStore.getState().undo();
    await waitFor(() => expect(useTasksStore.getState().tasks[0]!.someday).toBeFalsy());
    expect(useTasksStore.getState().tasks[0]!.plannedOn).toBe(TODAY);
  });

  it('deletes with an undo, and leaves the page', () => {
    const onClose = jest.fn();
    useTasksStore.setState({ tasks: [mk()], loaded: true });
    render(<TaskPage visible taskId="t" onClose={onClose} />);
    fireEvent.press(screen.getByLabelText('Delete'));
    expect(onClose).toHaveBeenCalled();
    expect(useTasksStore.getState().tasks).toHaveLength(0);
    expect(useUndoStore.getState().entry?.message).toBe('Deleted “Book the plumber”');
  });

  it('shows a repeat’s recent days, and offers Skip rather than Reschedule', async () => {
    useTasksStore.setState({
      tasks: [
        mk({
          title: 'Stretch',
          recurrence: 'daily',
          dueDate: '2026-10-21',
          completionLog: [
            { date: '2026-10-19', status: 'missed', completedAt: '2026-10-20T06:00:00.000Z' },
            { date: TODAY, status: 'completed', completedAt: new Date().toISOString() },
          ],
        }),
      ],
      loaded: true,
    });
    render(<TaskPage visible taskId="t" onClose={jest.fn()} />);
    expect(screen.getByText('Recent days')).toBeTruthy();
    expect(screen.getByText('1 of 2 done · 1 passed')).toBeTruthy();
    expect(screen.getByText('Passed')).toBeTruthy();
    expect(screen.getByLabelText('Skip…')).toBeTruthy();
    expect(screen.queryByLabelText('Reschedule…')).toBeNull();
    // Already done today: the button says what a tap would do, and the toast
    // offers the way back.
    fireEvent.press(screen.getByText('Done today · Undo'));
    await waitFor(() =>
      expect(useUndoStore.getState().entry?.message).toBe('Took back today’s “Stretch”'),
    );
    expect(screen.getByText('Mark complete')).toBeTruthy();
  });

  it('offers no Plan for today on a task already due today, nor day actions once done', () => {
    useTasksStore.setState({ tasks: [mk({ dueDate: TODAY })], loaded: true });
    const { unmount } = render(<TaskPage visible taskId="t" onClose={jest.fn()} />);
    expect(screen.queryByLabelText('Plan for today')).toBeNull();
    expect(screen.getByLabelText('Reschedule…')).toBeTruthy();
    unmount();
    useTasksStore.setState({
      tasks: [mk({ completed: true, completedAt: new Date().toISOString() })],
      loaded: true,
    });
    render(<TaskPage visible taskId="t" onClose={jest.fn()} />);
    expect(screen.getByText('Mark as not done')).toBeTruthy();
    expect(screen.queryByLabelText('Reschedule…')).toBeNull();
    expect(screen.queryByLabelText('Move to Someday')).toBeNull();
    expect(screen.getByText('Done today')).toBeTruthy();
  });

  it('closes when the task is deleted from its edit form, still showing it on the way out', () => {
    const onClose = jest.fn();
    useTasksStore.setState({ tasks: [mk()], loaded: true });
    render(<TaskPage visible taskId="t" onClose={onClose} />);
    act(() => useTasksStore.setState({ tasks: [] }));
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByText('Book the plumber')).toBeTruthy();
    expect(screen.queryByText('This task is no longer available.')).toBeNull();
  });

  it('says so when the task is gone', () => {
    useTasksStore.setState({ tasks: [], loaded: true });
    render(<TaskPage visible taskId="t" onClose={jest.fn()} />);
    expect(screen.getByText('This task is no longer available.')).toBeTruthy();
  });
});
