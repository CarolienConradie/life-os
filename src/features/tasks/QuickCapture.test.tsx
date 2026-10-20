jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { useTasksStore } from '@/store/tasksStore';

import { QuickCapture } from './QuickCapture';

// Monday 19 October 2026, so "tomorrow" is a known day.
beforeAll(() => {
  jest.useFakeTimers({
    now: new Date('2026-10-19T10:00:00'),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});
afterAll(() => {
  jest.useRealTimers();
});
beforeEach(() => {
  useTasksStore.setState({ tasks: [], loaded: true });
});

const field = () => screen.getByLabelText('Add a task');
const type = (text: string) => fireEvent.changeText(field(), text);
const enter = () => fireEvent(field(), 'submitEditing');

describe('QuickCapture', () => {
  it('shows what it read as chips, and adds it on Enter', () => {
    render(<QuickCapture />);
    type('email Sam tomorrow 9am #work');
    expect(screen.getByText('Tomorrow')).toBeTruthy();
    expect(screen.getByText('9:00 AM')).toBeTruthy();
    expect(screen.getByText('Work')).toBeTruthy();

    enter();
    const [added] = useTasksStore.getState().tasks;
    expect(added).toMatchObject({
      title: 'email Sam',
      dueDate: '2026-10-20',
      dueTime: '09:00',
      category: 'work',
    });
    // Cleared for the next one, and it says where this one went.
    expect(field().props.value).toBe('');
    expect(screen.getByText('Added “email Sam” · Tomorrow')).toBeTruthy();
  });

  it('gives a line with no date no date — Anytime, not due today', () => {
    render(<QuickCapture />);
    type('call the plumber');
    enter();
    expect(useTasksStore.getState().tasks[0]!.dueDate).toBeUndefined();
    expect(screen.getByText('Added “call the plumber” · Anytime')).toBeTruthy();
  });

  it('drops a reading when its chip is tapped, and keeps its words', () => {
    render(<QuickCapture />);
    type('submit report friday');
    fireEvent.press(screen.getByLabelText('Friday. Tap to keep it as words instead'));
    expect(screen.queryByText('Friday')).toBeNull();
    enter();
    expect(useTasksStore.getState().tasks[0]).toMatchObject({
      title: 'submit report friday',
      dueDate: undefined,
    });
  });

  it('does nothing on Enter with nothing typed', () => {
    render(<QuickCapture />);
    type('   ');
    enter();
    expect(useTasksStore.getState().tasks).toHaveLength(0);
  });

  it('hands what it read to the full form', () => {
    const onMore = jest.fn();
    render(<QuickCapture onMore={onMore} />);
    type('gym every mon, wed and fri 45m');
    fireEvent.press(screen.getByLabelText('More details'));
    expect(onMore).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'gym',
        recurrence: 'custom',
        recurrenceDays: [1, 3, 5],
        estimateMinutes: 45,
      }),
    );
  });
});
