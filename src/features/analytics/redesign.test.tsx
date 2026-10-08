import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { type Finding, finding } from '@/utils';

import { FindingTile } from './FindingTile';
import { RecordHeader } from './RecordHeader';
import { ForestPlot } from './viz/ForestPlot';

/**
 * The rules the redesigned screen draws by, held by tests rather than by eye:
 * three distinguishable states, no "how sure" without an interval, the detail
 * behind a tap, and a legend that counts what the strip shows.
 */

function ready(over: Partial<Parameters<typeof finding>[0]> = {}): Finding {
  return finding({
    id: 'f',
    title: 'Walk',
    n: 28,
    gate: 10,
    unit: 'scheduled days',
    statement: () => 'Logged on 24 of 28 scheduled days (86%).',
    precision: () => 'Consistent with a rate anywhere from 69% to 94%.',
    detail: () => '4 missed: 4 with nothing recorded.',
    figure: () => '86%',
    estimate: () => ({ value: 0.86, low: 0.69, high: 0.94, min: 0, max: 1, unit: 'percent' }),
    ...over,
  });
}

describe('FindingTile', () => {
  it('leads with the figure and keeps the interval a tap away', () => {
    render(<FindingTile finding={ready()} />);
    expect(screen.getByText('86%')).toBeTruthy();
    expect(screen.queryByText(/69% to 94%/)).toBeNull();
    fireEvent.press(screen.getByLabelText('How sure?'));
    expect(screen.getByText(/69% to 94%/)).toBeTruthy();
  });

  it('shows a waiting finding as progress, with no figure', () => {
    render(<FindingTile finding={ready({ n: 4, gap: () => 'The habit is 4 days old.' })} />);
    expect(screen.getByText('4 of 10 scheduled days')).toBeTruthy();
    expect(screen.queryByText('86%')).toBeNull();
    fireEvent.press(screen.getByLabelText('Why waiting?'));
    expect(screen.getByText('The habit is 4 days old.')).toBeTruthy();
  });

  it('shows a blocked finding as its reason, with no progress bar', () => {
    render(
      <FindingTile finding={ready({ blockedBy: () => 'Two windows are tied for lowest.' })} />,
    );
    expect(screen.getByText('Two windows are tied for lowest.')).toBeTruthy();
    expect(screen.queryByText(/of 10 scheduled days/)).toBeNull();
  });

  it('does not offer "How sure?" for a count with no interval', () => {
    render(<FindingTile finding={ready({ precision: undefined, estimate: undefined })} />);
    expect(screen.queryByLabelText('How sure?')).toBeNull();
    expect(screen.getByLabelText('Details')).toBeTruthy();
  });
});

describe('ForestPlot', () => {
  const rows = [
    {
      key: 'a',
      label: 'Read',
      estimate: { value: 0.5, low: 0.3, high: 0.7, min: 0, max: 1, unit: 'percent' as const },
      figure: '50%',
      details: ['Consistent with 30% to 70%.'],
    },
    { key: 'b', label: 'Journal', estimate: null, figure: '4/10' },
  ];

  it('draws a row per estimate, and a waiting row as waiting', () => {
    render(<ForestPlot rows={rows} min={0} max={1} ticks={[[0, '0%']]} />);
    expect(screen.getByText('Read')).toBeTruthy();
    expect(screen.getByText('50%')).toBeTruthy();
    expect(screen.getByText('waiting')).toBeTruthy();
  });

  it('opens a row to show what it was built from', () => {
    render(<ForestPlot rows={rows} min={0} max={1} ticks={[]} />);
    expect(screen.queryByText('Consistent with 30% to 70%.')).toBeNull();
    fireEvent.press(screen.getByLabelText('Read: 50%. Consistent with 30% to 70%.'));
    expect(screen.getByText('Consistent with 30% to 70%.')).toBeTruthy();
  });

  it('says so when there is nothing to plot', () => {
    render(<ForestPlot rows={[]} min={0} max={1} ticks={[]} emptyLabel="No habits." />);
    expect(screen.getByText('No habits.')).toBeTruthy();
  });
});

describe('RecordHeader', () => {
  it('counts each kind of day in the legend, and only the kinds present', () => {
    const days = [
      { date: '2026-09-01', kind: 'recorded' as const },
      { date: '2026-09-02', kind: 'recorded' as const },
      { date: '2026-09-03', kind: 'absent' as const },
      { date: '2026-09-04', kind: 'closed' as const },
    ];
    render(<RecordHeader coverage={null} days={days} windowLabel="last 4 weeks" />);
    expect(screen.getByText('Recorded · 2')).toBeTruthy();
    expect(screen.getByText('App not opened · 1')).toBeTruthy();
    expect(screen.getByText('Closed, nothing to log · 1')).toBeTruthy();
    expect(screen.queryByText(/Opened, nothing said/)).toBeNull();
  });
});
