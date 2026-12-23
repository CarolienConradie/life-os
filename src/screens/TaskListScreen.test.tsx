jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), canGoBack: () => true }),
  useRoute: () => ({ params: { listId: 'reno' } }),
}));

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { TaskComposer } from '@/features/tasks/TaskComposer';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { useTodayStore } from '@/store/todayStore';
import type { Task } from '@/types';

import { TaskListScreen } from './TaskListScreen';

const TODAY = '2026-10-21';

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
    category: 'reno',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
    ...over,
  }) as Task;

beforeEach(() => {
  useSettingsStore.setState({
    customTaskCategories: [
      {
        id: 'reno',
        label: 'Kitchen reno',
        icon: 'hammer-outline',
        color: '#123456',
        sections: ['Plan', 'Buy'],
      },
    ],
  });
  useTasksStore.setState({
    tasks: [
      mk('Measure the cabinets', { section: 'Plan' }),
      mk('Order tiles', { section: 'Buy' }),
      mk('Call the plumber'),
      mk('Pick a colour', { completed: true, completedAt: '2026-10-20T12:00:00.000Z' }),
      mk('Elsewhere', { category: 'work' }),
    ],
    loaded: true,
  });
});

describe('a list’s page', () => {
  it('shows its open tasks under its sections, and what’s done folded away', () => {
    render(<TaskListScreen />);
    expect(screen.getByText('Kitchen reno')).toBeTruthy();
    expect(screen.getByText('3 open · 2 sections')).toBeTruthy();
    expect(screen.getByText('Plan')).toBeTruthy();
    expect(screen.getByText('Measure the cabinets')).toBeTruthy();
    expect(screen.getByText('Order tiles')).toBeTruthy();
    expect(screen.queryByText('Elsewhere')).toBeNull();
    expect(screen.queryByText('Pick a colour')).toBeNull();
    fireEvent.press(screen.getByLabelText('Done, 1'));
    expect(screen.getByText('Pick a colour')).toBeTruthy();
  });

  it('files what’s added from its + into the list', async () => {
    render(<TaskListScreen />);
    fireEvent.press(screen.getByLabelText('Add a task to Kitchen reno'));
    fireEvent.changeText(screen.getByTestId('task-composer-title'), 'Buy grout');
    await act(async () => {
      fireEvent.press(screen.getByTestId('task-composer-submit'));
    });
    await waitFor(() =>
      expect(useTasksStore.getState().tasks.find((t) => t.title === 'Buy grout')?.category).toBe(
        'reno',
      ),
    );
  });

  it('renames a section, taking its tasks along, and removes one, clearing it from its tasks', () => {
    render(<TaskListScreen />);
    fireEvent.press(screen.getByLabelText('Edit the list Kitchen reno'));
    fireEvent.changeText(screen.getByLabelText('Section 1'), 'Design');
    fireEvent.press(screen.getByLabelText('Remove section Buy'));
    fireEvent.press(screen.getByText('Save'));
    expect(useSettingsStore.getState().customTaskCategories[0]!.sections).toEqual(['Design']);
    const byTitle = (t: string) => useTasksStore.getState().tasks.find((x) => x.title === t)!;
    expect(byTitle('Measure the cabinets').section).toBe('Design');
    expect(byTitle('Order tiles').section).toBeUndefined();
  });
});

describe('a list and its section in the form', () => {
  it('offers the chosen list’s sections, and saves the one picked', async () => {
    render(<TaskComposer visible onClose={jest.fn()} />);
    fireEvent.changeText(screen.getByTestId('task-composer-title'), 'Book an electrician');
    expect(screen.queryByText('No section')).toBeNull();
    fireEvent.press(screen.getByText('Kitchen reno'));
    fireEvent.press(screen.getByText('Plan'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('task-composer-submit'));
    });
    await waitFor(() =>
      expect(
        useTasksStore.getState().tasks.find((t) => t.title === 'Book an electrician'),
      ).toMatchObject({ category: 'reno', section: 'Plan' }),
    );
  });
});
