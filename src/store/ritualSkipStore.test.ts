import { useRitualSkipStore } from './ritualSkipStore';

const DAY = '2026-07-26';

beforeEach(() => {
  useRitualSkipStore.setState({ skips: {}, loaded: true });
});

describe('ritual skip store', () => {
  it('skip/unskip toggles a ritual for a day', () => {
    const s = () => useRitualSkipStore.getState();
    expect(s().isSkipped('morning', DAY)).toBe(false);

    s().skip('morning', DAY);
    expect(s().isSkipped('morning', DAY)).toBe(true);
    expect(s().isSkipped('evening', DAY)).toBe(false);

    s().unskip('morning', DAY);
    expect(s().isSkipped('morning', DAY)).toBe(false);
  });

  it('skips are scoped per day', () => {
    const s = () => useRitualSkipStore.getState();
    s().skip('evening', DAY);
    expect(s().isSkipped('evening', DAY)).toBe(true);
    expect(s().isSkipped('evening', '2026-07-27')).toBe(false);
  });

  it('skipping the same ritual twice is idempotent', () => {
    const s = () => useRitualSkipStore.getState();
    s().skip('morning', DAY);
    s().skip('morning', DAY);
    expect(s().skips[DAY]).toEqual(['morning']);
  });
});
