import { addDays, formatDuration, pastDay, todayISO } from './date';

describe('formatDuration', () => {
  it('formats minutes, hours, and combinations', () => {
    expect(formatDuration(45)).toBe('45m');
    expect(formatDuration(60)).toBe('1h');
    expect(formatDuration(90)).toBe('1h 30m');
    expect(formatDuration(120)).toBe('2h');
    expect(formatDuration(135)).toBe('2h 15m');
  });

  it('returns an empty string for zero or invalid input', () => {
    expect(formatDuration(0)).toBe('');
    expect(formatDuration(-10)).toBe('');
    expect(formatDuration(NaN)).toBe('');
  });
});

describe('pastDay', () => {
  it('never says "overdue" — a finished thing cannot be late', () => {
    const today = todayISO();
    expect(pastDay(today)).toBe('Today');
    expect(pastDay(addDays(today, -1))).toBe('Yesterday');
    expect(pastDay(addDays(today, -3))).toBe('3d ago');
    // Beyond a week it falls back to a plain date, not a countdown.
    expect(pastDay(addDays(today, -16))).not.toMatch(/overdue|ago/);
  });

  it('returns an empty string for no date', () => {
    expect(pastDay(undefined)).toBe('');
    expect(pastDay(null)).toBe('');
  });
});
