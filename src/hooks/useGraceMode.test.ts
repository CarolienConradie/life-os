/**
 * Grace used to be derived only from cycle phase, which meant it could never
 * fire: period logging lives on a retired route, so there was never any cycle
 * history to derive from. These pin the manual window that gives it a way in.
 */
import { isManualGraceDay } from './useGraceMode';

describe('isManualGraceDay', () => {
  const window = { from: '2026-08-10', until: '2026-08-16' };

  it('forgives the first and last day of the window', () => {
    expect(isManualGraceDay('2026-08-10', window)).toBe(true);
    expect(isManualGraceDay('2026-08-16', window)).toBe(true);
  });

  it('forgives a day inside the window', () => {
    expect(isManualGraceDay('2026-08-13', window)).toBe(true);
  });

  it('does not forgive the day after it ends', () => {
    expect(isManualGraceDay('2026-08-17', window)).toBe(false);
  });

  /**
   * The reason the window stores a start as well as an end. Keyed off an end
   * date alone, every date in history would compare as "before the end" and be
   * silently forgiven — which would quietly inflate every streak in the app.
   */
  it('does not forgive dates before the window opened', () => {
    expect(isManualGraceDay('2026-08-09', window)).toBe(false);
    expect(isManualGraceDay('2020-01-01', window)).toBe(false);
  });

  it('forgives nothing when no window is set', () => {
    expect(isManualGraceDay('2026-08-13', {})).toBe(false);
    expect(isManualGraceDay('2026-08-13', { from: '2026-08-10' })).toBe(false);
    expect(isManualGraceDay('2026-08-13', { until: '2026-08-16' })).toBe(false);
  });
});
