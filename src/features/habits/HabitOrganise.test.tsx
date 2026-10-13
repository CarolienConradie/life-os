import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import type { Habit } from '@/types';

import { HabitCategoryFilter } from './HabitCategoryFilter';
import { HabitReorderList } from './HabitReorderList';

function habit(id: string, over: Partial<Habit> = {}): Habit {
  return {
    id,
    userId: 'u',
    name: id,
    icon: 'leaf-outline',
    color: '#7E9B8A',
    category: 'health',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    createdAt: '2026-01-01T08:00:00.000Z',
    updatedAt: '2026-01-01T08:00:00.000Z',
    ...over,
  } as Habit;
}

describe('HabitCategoryFilter', () => {
  const habits = [habit('a'), habit('b'), habit('c', { category: 'focus' })];

  it('says what is showing and how many, in one button', () => {
    render(<HabitCategoryFilter habits={habits} value="all" onChange={() => {}} />);
    expect(screen.getByLabelText('Showing All habits, 3 habits. Change category')).toBeTruthy();
  });

  it('lists every category with its count, and picks one', () => {
    const onChange = jest.fn();
    render(<HabitCategoryFilter habits={habits} value="all" onChange={onChange} />);
    fireEvent.press(screen.getByLabelText('Showing All habits, 3 habits. Change category'));
    expect(screen.getByLabelText('Health, 2 habits')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Focus, 1 habit'));
    expect(onChange).toHaveBeenCalledWith('focus');
  });

  it('ends the list with a way to add a category', () => {
    render(<HabitCategoryFilter habits={habits} value="all" onChange={() => {}} />);
    fireEvent.press(screen.getByLabelText('Showing All habits, 3 habits. Change category'));
    expect(screen.getByText('New category…')).toBeTruthy();
  });
});

describe('HabitReorderList', () => {
  const habits = [
    habit('walk', { reminderTime: '07:00' }),
    habit('water', { reminderTime: '08:00' }),
    habit('read', { reminderTime: '21:00' }),
  ];

  it('groups by part of the day', () => {
    render(<HabitReorderList habits={habits} onReorder={() => {}} />);
    expect(screen.getByText('Morning')).toBeTruthy();
    expect(screen.getByText('Evening')).toBeTruthy();
  });

  it('moves a habit up within its part, and returns the whole order', () => {
    const onReorder = jest.fn();
    render(<HabitReorderList habits={habits} onReorder={onReorder} />);
    fireEvent.press(screen.getByLabelText('Move water up'));
    expect(onReorder).toHaveBeenCalledWith(['water', 'walk', 'read']);
  });

  it('cannot move the first habit up or the last one down', () => {
    const onReorder = jest.fn();
    render(<HabitReorderList habits={habits} onReorder={onReorder} />);
    fireEvent.press(screen.getByLabelText('Move walk up'));
    fireEvent.press(screen.getByLabelText('Move read down'));
    expect(onReorder).not.toHaveBeenCalled();
  });
});
