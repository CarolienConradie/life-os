import { recurrenceLabel } from './tasks';

describe('recurrenceLabel', () => {
  it('names chosen days, Monday first, instead of "Custom"', () => {
    expect(recurrenceLabel('custom', [5, 1, 3])).toBe('Mon, Wed, Fri');
    expect(recurrenceLabel('custom', [0, 6])).toBe('Sat, Sun');
    expect(recurrenceLabel('custom', [])).toBe('Custom days');
  });

  it('keeps the preset names', () => {
    expect(recurrenceLabel('biweekly')).toBe('Every 2 weeks');
    expect(recurrenceLabel('daily')).toBe('Daily');
  });
});
