import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { addDays, formatDate, todayISO } from '@/utils';

import { HabitPauseSheet } from './HabitPauseSheet';

describe('HabitPauseSheet', () => {
  const today = todayISO();

  it('pauses for a week from today by default, and says so', () => {
    const onConfirm = jest.fn();
    render(<HabitPauseSheet visible title="Pause Walk" onClose={() => {}} onConfirm={onConfirm} />);
    expect(screen.getByText(`From today to ${formatDate(addDays(today, 6))}.`)).toBeTruthy();
    fireEvent.press(screen.getByText('Pause'));
    expect(onConfirm).toHaveBeenCalledWith(today, addDays(today, 6), undefined);
  });

  it('pauses until resumed, from tomorrow, with a reason', () => {
    const onConfirm = jest.fn();
    render(
      <HabitPauseSheet visible title="Pause all habits" onClose={() => {}} onConfirm={onConfirm} />,
    );
    fireEvent.press(screen.getByText('Tomorrow'));
    fireEvent.press(screen.getByText('Until I resume'));
    fireEvent.press(screen.getByText('Holiday'));
    fireEvent.press(screen.getByText('Pause'));
    expect(onConfirm).toHaveBeenCalledWith(addDays(today, 1), null, 'holiday');
  });

  it('will not pause to a date without one', () => {
    const onConfirm = jest.fn();
    render(<HabitPauseSheet visible title="Pause Walk" onClose={() => {}} onConfirm={onConfirm} />);
    fireEvent.press(screen.getByText('Until a date'));
    expect(screen.getByText('Pick a last day on or after the first.')).toBeTruthy();
  });
});
