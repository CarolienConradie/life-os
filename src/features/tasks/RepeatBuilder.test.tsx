jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { useTasksStore } from '@/store/tasksStore';

import { TaskComposer } from './TaskComposer';

const TODAY = '2026-10-21';

beforeAll(() => {
  jest.useFakeTimers({
    now: new Date(`${TODAY}T10:00:00`),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});
afterAll(() => {
  jest.useRealTimers();
});

describe('the form’s repeat builder', () => {
  it('saves a rule a preset can’t say, with the nearest preset beside it', async () => {
    useTasksStore.setState({ tasks: [], loaded: true });
    render(<TaskComposer visible onClose={jest.fn()} defaultDueToday />);
    fireEvent.changeText(screen.getByTestId('task-composer-title'), 'Water the ferns');
    fireEvent.press(screen.getByLabelText('More options'));
    fireEvent.press(screen.getByLabelText('Repeat: Never'));
    fireEvent.press(screen.getByText('Custom…'));
    fireEvent.press(screen.getByText('day'));
    fireEvent.press(screen.getAllByLabelText('One more')[0]!);
    fireEvent.press(screen.getAllByLabelText('One more')[0]!);
    // Said on its line, and under the builder.
    expect(screen.getByLabelText('Repeat: Every 3 days')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('task-composer-submit'));
    });
    await waitFor(() => expect(useTasksStore.getState().tasks).toHaveLength(1));
    const [task] = useTasksStore.getState().tasks;
    expect(task).toMatchObject({
      title: 'Water the ferns',
      recurrence: 'daily',
      recurrenceRule: { freq: 'day', every: 3, start: TODAY },
      dueDate: TODAY,
    });
  });

  it('writes no rule for a preset task whose repeat wasn’t touched', async () => {
    useTasksStore.setState({
      tasks: [
        {
          id: 't',
          userId: 'local',
          title: 'Gym',
          category: 'health',
          priority: 'none',
          recurrence: 'weekly',
          dueDate: TODAY,
          completed: false,
          completedAt: null,
          createdAt: '2026-10-01T08:00:00.000Z',
          updatedAt: '2026-10-01T08:00:00.000Z',
        },
      ],
      loaded: true,
    });
    const task = useTasksStore.getState().tasks[0]!;
    render(<TaskComposer visible task={task} onClose={jest.fn()} />);
    // A repeat already set is in sight without opening anything.
    expect(screen.getByLabelText('Repeat: Weekly on Wed')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('task-composer-title'), 'Gym, legs');
    await act(async () => {
      fireEvent.press(screen.getByTestId('task-composer-submit'));
    });
    // A repeat asks which occurrences; the title for all of them.
    await act(async () => {
      fireEvent.press(screen.getByText('This and all future'));
    });
    const [saved] = useTasksStore.getState().tasks;
    expect(saved).toMatchObject({ title: 'Gym, legs', recurrence: 'weekly' });
    expect(saved!.recurrenceRule).toBeUndefined();
  });
});
