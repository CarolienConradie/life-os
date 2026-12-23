jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { useTasksStore } from '@/store/tasksStore';
import { useTodayStore } from '@/store/todayStore';
import { useUndoStore } from '@/store/undoStore';
import type { Task, TaskMove } from '@/types';

import { SlippingSheet } from './SlippingSheet';
import { TaskPage } from './TaskPage';
import { TaskRow } from './TaskRow';
import { changeTasksWithUndo } from './taskUndo';

const TODAY = '2026-10-20';
const AT = '2026-10-15T08:00:00.000Z';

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
    title: 'Book the dentist',
    category: 'health',
    priority: 'none',
    recurrence: 'none',
    dueDate: TODAY,
    completed: false,
    completedAt: null,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
    ...over,
  }) as Task;

const moved = (n: number): TaskMove[] =>
  Array.from({ length: n }, (_, i) => ({
    field: 'due',
    from: `2026-10-0${i + 1}`,
    to: `2026-10-0${i + 2}`,
    at: AT,
  }));

const stored = () => useTasksStore.getState().tasks[0]!;

describe('moves in the store', () => {
  it('keeps a reschedule, and its undo takes it back off', async () => {
    useTasksStore.setState({ tasks: [mk()], loaded: true });
    await changeTasksWithUndo(['t'], 'Moved', () =>
      useTasksStore.getState().reschedule('t', '2026-10-23'),
    );
    expect(stored().moves).toEqual([
      expect.objectContaining({ field: 'due', from: TODAY, to: '2026-10-23' }),
    ]);
    useUndoStore.getState().undo();
    await Promise.resolve();
    expect(stored().dueDate).toBe(TODAY);
    expect(stored().moves).toBeUndefined();
  });

  it('doesn’t count an undo of a first date as a move', async () => {
    useTasksStore.setState({ tasks: [mk({ dueDate: undefined })], loaded: true });
    await changeTasksWithUndo(['t'], 'Moved', () =>
      useTasksStore.getState().reschedule('t', '2026-10-23'),
    );
    expect(stored().moves).toBeUndefined();
    useUndoStore.getState().undo();
    await Promise.resolve();
    expect(stored().dueDate).toBeUndefined();
    expect(stored().moves).toBeUndefined();
  });

  it('keeps a batch reschedule, and a plan carried to another day', async () => {
    useTasksStore.setState({ tasks: [mk({ plannedOn: '2026-10-19' })], loaded: true });
    await useTasksStore.getState().rescheduleMany(['t'], '2026-10-24');
    await useTasksStore.getState().planFor(['t'], TODAY);
    expect(stored().moves?.map((m) => [m.field, m.from, m.to])).toEqual([
      ['due', TODAY, '2026-10-24'],
      ['planned', '2026-10-19', TODAY],
    ]);
  });

  it('doesn’t count parking in Someday', async () => {
    useTasksStore.setState({ tasks: [mk({ plannedOn: TODAY })], loaded: true });
    await useTasksStore.getState().setSomeday(['t'], true);
    expect(stored().someday).toBe(true);
    expect(stored().moves).toBeUndefined();
  });
});

describe('moves on screen', () => {
  it('says so on the row once it’s moved three times, not before', () => {
    const { rerender } = render(<TaskRow task={mk({ moves: moved(2) })} onToggle={jest.fn()} />);
    expect(screen.queryByText(/Moved/)).toBeNull();
    rerender(<TaskRow task={mk({ moves: moved(3) })} onToggle={jest.fn()} />);
    expect(screen.getByText('Moved 3× · first due Oct 1')).toBeTruthy();
  });

  it('lists the moves on the page, newest first', () => {
    useTasksStore.setState({ tasks: [mk({ moves: moved(2) })], loaded: true });
    render(<TaskPage visible taskId="t" onClose={jest.fn()} />);
    expect(screen.getByText('2 times')).toBeTruthy();
    const lines = screen.getAllByText(/^Due Oct/).map((n) => n.props.children);
    expect(lines).toEqual(['Due Oct 2 → Oct 3', 'Due Oct 1 → Oct 2']);
  });
});

describe('SlippingSheet', () => {
  it('plans, parks or deletes each, saying which, with an undo on the row', async () => {
    useTasksStore.setState({
      tasks: [
        mk({ id: 'a', title: 'Book the dentist', moves: moved(4) }),
        mk({ id: 'b', title: 'Return the jacket', dueDate: '2026-10-08' }),
        mk({ id: 'c', title: 'Fix the gate', moves: moved(3) }),
        mk({ id: 'd', title: 'Fine as it is' }),
      ],
      loaded: true,
    });
    render(<SlippingSheet visible onClose={jest.fn()} />);
    expect(screen.getByText('Moved 4× · first due Oct 1')).toBeTruthy();
    expect(screen.getByText('12d overdue')).toBeTruthy();
    expect(screen.queryByText('Fine as it is')).toBeNull();

    fireEvent.press(screen.getByLabelText('Plan Book the dentist for today'));
    fireEvent.press(screen.getByLabelText('Park Return the jacket in Someday'));
    fireEvent.press(screen.getByLabelText('Delete Fix the gate'));
    await Promise.resolve();
    const byId = (id: string) => useTasksStore.getState().tasks.find((t) => t.id === id);
    expect(byId('a')!.plannedOn).toBe(TODAY);
    expect(byId('b')!.someday).toBe(true);
    expect(byId('c')).toBeUndefined();
    // Still listed, saying what was chosen.
    expect(screen.getByText('Planned for today')).toBeTruthy();
    expect(screen.getByText('Parked in Someday')).toBeTruthy();
    expect(screen.getByText('Deleted')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Undo: Deleted, Fix the gate'));
    fireEvent.press(screen.getByLabelText('Undo: Parked in Someday, Return the jacket'));
    await Promise.resolve();
    expect(byId('c')).toBeTruthy();
    expect(byId('b')!.someday).toBeFalsy();
    expect(byId('b')!.dueDate).toBe('2026-10-08');
    expect(screen.getByLabelText('Delete Fix the gate')).toBeTruthy();
  });
});
