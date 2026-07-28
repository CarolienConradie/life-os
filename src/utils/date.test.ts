import { formatDuration } from './date';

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
