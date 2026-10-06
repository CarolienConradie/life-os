import { render, screen } from '@testing-library/react-native';
import React from 'react';

import type { RoutineDay } from '@/utils';

import { RoutineRunCard } from './RoutineRunCard';

/**
 * The strip has to show today without charging it.
 *
 * A day that has not finished is drawn as `pending`: it keeps its cell, so the
 * strip stays a calendar rather than silently losing its last day, and it stays
 * out of the rate underneath. The legend only names the state while there is one
 * on screen, which is only ever today.
 */

function day(date: string, outcome: RoutineDay['outcome']): RoutineDay {
  return { date, outcome, scheduled: true, standIn: false };
}

describe('RoutineRunCard', () => {
  it('keeps a cell for today and names it as not yet decided', () => {
    render(
      <RoutineRunCard
        name="Morning"
        days={[day('2026-09-29', 'finished'), day('2026-09-30', 'pending')]}
        findings={[]}
      />,
    );
    expect(screen.getByLabelText('2026-09-30: pending')).toBeTruthy();
    expect(screen.getByText('today, not yet')).toBeTruthy();
  });

  it('leaves that legend entry out on a window with no pending day', () => {
    render(
      <RoutineRunCard
        name="Morning"
        days={[day('2026-09-29', 'finished'), day('2026-09-30', 'untouched')]}
        findings={[]}
      />,
    );
    expect(screen.queryByText('today, not yet')).toBeNull();
    expect(screen.getByText('untouched')).toBeTruthy();
  });
});
