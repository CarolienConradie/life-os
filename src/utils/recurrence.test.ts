import { isRecurring, nextOccurrence } from './recurrence';

describe('nextOccurrence', () => {
  it('daily advances by 1 day', () => {
    expect(nextOccurrence('2026-06-01', 'daily')).toBe('2026-06-02');
  });

  it('weekly advances by 7 days', () => {
    expect(nextOccurrence('2026-06-01', 'weekly')).toBe('2026-06-08');
  });

  it('biweekly advances by 14 days', () => {
    expect(nextOccurrence('2026-06-01', 'biweekly')).toBe('2026-06-15');
  });

  it('monthly preserves day of month', () => {
    expect(nextOccurrence('2026-06-15', 'monthly')).toBe('2026-07-15');
  });

  it('monthly clamps to last day when next month is shorter', () => {
    expect(nextOccurrence('2026-01-31', 'monthly')).toBe('2026-02-28');
  });

  it('quarterly advances by 3 months', () => {
    expect(nextOccurrence('2026-06-15', 'quarterly')).toBe('2026-09-15');
  });

  it('yearly advances by 1 year', () => {
    expect(nextOccurrence('2026-06-15', 'yearly')).toBe('2027-06-15');
  });

  it('yearly clamps Feb 29 to Feb 28 in a non-leap year', () => {
    // 2028 is a leap year, 2029 is not — Feb 29 must not spill into March.
    expect(nextOccurrence('2028-02-29', 'yearly')).toBe('2029-02-28');
  });

  it('monthly clamps the 31st to the last day of a shorter month', () => {
    // Jan 31 → Feb 28 (2027 is not a leap year), not March 3.
    expect(nextOccurrence('2027-01-31', 'monthly')).toBe('2027-02-28');
  });

  it('quarterly clamps to the last valid day of the target month', () => {
    // Nov 30 + 3 months → Feb 28/29, not March 2.
    expect(nextOccurrence('2026-11-30', 'quarterly')).toBe('2027-02-28');
  });

  it('weekdays skips Saturday and Sunday', () => {
    // 2026-06-05 is a Friday → next weekday should be Monday 2026-06-08
    expect(nextOccurrence('2026-06-05', 'weekdays')).toBe('2026-06-08');
  });

  it('weekdays from Friday to Monday', () => {
    expect(nextOccurrence('2026-06-04', 'weekdays')).toBe('2026-06-05');
  });

  it('custom with specific days advances to the next matching day', () => {
    // 2026-06-01 is Monday → next Mon/Wed/Fri should be Wed 2026-06-03
    expect(nextOccurrence('2026-06-01', 'custom', [1, 3, 5])).toBe('2026-06-03');
  });

  it('custom with empty recurrenceDays returns input unchanged', () => {
    expect(nextOccurrence('2026-06-01', 'custom', [])).toBe('2026-06-01');
  });

  it('custom with undefined recurrenceDays returns input unchanged', () => {
    expect(nextOccurrence('2026-06-01', 'custom')).toBe('2026-06-01');
  });

  it('none returns the input unchanged', () => {
    expect(nextOccurrence('2026-06-01', 'none')).toBe('2026-06-01');
  });

  it('handles year boundary', () => {
    expect(nextOccurrence('2026-12-31', 'daily')).toBe('2027-01-01');
  });
});

describe('isRecurring', () => {
  it('returns false for none', () => {
    expect(isRecurring('none')).toBe(false);
  });

  it('returns true for all other types', () => {
    expect(isRecurring('daily')).toBe(true);
    expect(isRecurring('weekly')).toBe(true);
    expect(isRecurring('biweekly')).toBe(true);
    expect(isRecurring('weekdays')).toBe(true);
    expect(isRecurring('custom')).toBe(true);
    expect(isRecurring('monthly')).toBe(true);
    expect(isRecurring('quarterly')).toBe(true);
    expect(isRecurring('yearly')).toBe(true);
  });
});
