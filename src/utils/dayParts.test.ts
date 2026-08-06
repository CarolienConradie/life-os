import { dayPartLabel, formatTimeLabel, isDayPart, timeSortKey } from './dayParts';

describe('dayParts', () => {
  describe('isDayPart', () => {
    it('accepts the three day-part tokens', () => {
      expect(isDayPart('morning')).toBe(true);
      expect(isDayPart('afternoon')).toBe(true);
      expect(isDayPart('evening')).toBe(true);
    });

    it('rejects clocks, undefined and other strings', () => {
      expect(isDayPart('09:00')).toBe(false);
      expect(isDayPart(undefined)).toBe(false);
      expect(isDayPart('noon')).toBe(false);
    });
  });

  describe('dayPartLabel', () => {
    it('maps each token to its capitalized label', () => {
      expect(dayPartLabel('morning')).toBe('Morning');
      expect(dayPartLabel('afternoon')).toBe('Afternoon');
      expect(dayPartLabel('evening')).toBe('Evening');
    });

    it('returns null for non-day-parts', () => {
      expect(dayPartLabel('18:00')).toBeNull();
      expect(dayPartLabel(undefined)).toBeNull();
    });
  });

  describe('timeSortKey', () => {
    it('resolves a day part to its representative time', () => {
      expect(timeSortKey('morning')).toBe('09:00');
      expect(timeSortKey('afternoon')).toBe('14:00');
      expect(timeSortKey('evening')).toBe('19:00');
    });

    it('passes clock times and undefined through unchanged', () => {
      expect(timeSortKey('08:00')).toBe('08:00');
      expect(timeSortKey(undefined)).toBeUndefined();
    });
  });

  describe('formatTimeLabel', () => {
    it('labels day parts with their name', () => {
      expect(formatTimeLabel('morning')).toBe('Morning');
      expect(formatTimeLabel('evening')).toBe('Evening');
    });

    it('formats a clock time', () => {
      expect(formatTimeLabel('07:30')).toMatch(/7:30/);
    });

    it('returns empty for no time', () => {
      expect(formatTimeLabel(undefined)).toBe('');
    });
  });
});
