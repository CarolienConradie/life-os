import { animateLayout } from './animation';

type ReduceMotionListener = (on: boolean) => void;

/**
 * Loads a fresh copy of the module with Reduce Motion set as given. It reads the
 * setting once at import, so the spies have to be in place on the same
 * `react-native` instance the module will require.
 */
async function loadWithReduceMotion(enabled: boolean) {
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const rn = require('react-native');
  const listeners: ReduceMotionListener[] = [];
  jest.spyOn(rn.AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(enabled);
  jest.spyOn(rn.AccessibilityInfo, 'addEventListener').mockImplementation((...args: unknown[]) => {
    const [event, cb] = args as [string, ReduceMotionListener];
    if (event === 'reduceMotionChanged') listeners.push(cb);
    return { remove: () => {} };
  });
  const configureNext = jest
    .spyOn(rn.LayoutAnimation, 'configureNext')
    .mockImplementation(() => {});

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('./animation') as typeof import('./animation');
  await new Promise((resolve) => setImmediate(resolve)); // let the read settle

  return { animateLayout: mod.animateLayout, configureNext, listeners };
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('animateLayout', () => {
  it('calls LayoutAnimation.configureNext without throwing', () => {
    expect(animateLayout).not.toThrow();

    animateLayout();
    animateLayout();
  });

  it('animates when Reduce Motion is off', async () => {
    const { animateLayout: animate, configureNext } = await loadWithReduceMotion(false);
    animate();
    expect(configureNext).toHaveBeenCalledTimes(1);
  });

  it('does nothing when Reduce Motion is on', async () => {
    const { animateLayout: animate, configureNext } = await loadWithReduceMotion(true);
    animate();
    expect(configureNext).not.toHaveBeenCalled();
  });

  it('notices the setting being turned on without a relaunch', async () => {
    const { animateLayout: animate, configureNext, listeners } = await loadWithReduceMotion(false);
    expect(listeners).toHaveLength(1);

    listeners[0]?.(true);
    animate();
    expect(configureNext).not.toHaveBeenCalled();

    listeners[0]?.(false);
    animate();
    expect(configureNext).toHaveBeenCalledTimes(1);
  });
});
