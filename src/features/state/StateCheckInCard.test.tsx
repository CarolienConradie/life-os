import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { EVENING_STATE_VARIABLES, MORNING_STATE_VARIABLES } from '@/constants/dailyState';

import { answeredIn, StateCheckInCard, type StateValues } from './StateCheckInCard';

const morning = MORNING_STATE_VARIABLES;

function renderCard(values: StateValues, onChange = jest.fn()) {
  render(<StateCheckInCard variables={morning} values={values} onChange={onChange} />);
  return onChange;
}

describe('StateCheckInCard', () => {
  it('renders every question in the slot', () => {
    renderCard({});
    for (const v of morning) expect(screen.getByText(v.question)).toBeTruthy();
    expect(screen.getAllByText('Not answered')).toHaveLength(morning.length);
  });

  it('shows nothing pre-selected — an untouched row reads as unanswered', () => {
    renderCard({});
    // No numeric readout anywhere: a seeded mid-scale default would make
    // "didn't answer" and "answered 6" the same value in the dataset.
    expect(screen.queryByText('6')).toBeNull();
    expect(screen.getAllByText('—')).toHaveLength(morning.length);
  });

  it('reports the chosen number for the tapped segment', () => {
    const onChange = renderCard({});

    fireEvent.press(screen.getByLabelText('Mood 7 of 10'));

    expect(onChange).toHaveBeenCalledWith('mood', 7);
  });

  it('offers a clear that returns a row to unanswered, not to another number', () => {
    const onChange = renderCard({ mood: 7 });

    fireEvent.press(screen.getByLabelText('Clear Mood'));

    expect(onChange).toHaveBeenCalledWith('mood', null);
  });

  it('shows a clear affordance only on answered rows', () => {
    renderCard({ mood: 7 });

    expect(screen.getAllByText('Not answered')).toHaveLength(morning.length - 1);
    expect(screen.getByLabelText('Clear Mood')).toBeTruthy();
  });
});

describe('answeredIn', () => {
  it('counts answered measures and ignores nulls', () => {
    expect(answeredIn(morning, {})).toBe(0);
    expect(answeredIn(morning, { mood: 7, energy: null })).toBe(1);
    expect(answeredIn(morning, { mood: 1, energy: 10 })).toBe(2);
  });

  it('counts only measures belonging to the slot it is asked about', () => {
    // `meaning` is an evening variable; it must not count toward morning
    // coverage just because it happens to be present in the values object.
    expect(answeredIn(morning, { meaning: 8 })).toBe(0);
    expect(answeredIn(EVENING_STATE_VARIABLES, { meaning: 8 })).toBe(1);
  });

  it('treats 1 as an answer — it is a value, not a falsy blank', () => {
    expect(answeredIn(morning, { mood: 1 })).toBe(1);
  });
});
