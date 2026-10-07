import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { useAnswerTimer } from './useAnswerTimer';

/**
 * The timer's one job beyond subtraction: refusing to report a number once it
 * has stopped meaning time spent answering.
 */

let listener: ((state: AppStateStatus) => void) | null = null;

beforeEach(() => {
  jest.useFakeTimers();
  listener = null;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    listener = handler as (state: AppStateStatus) => void;
    return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('useAnswerTimer', () => {
  it('reports the time since the form opened', () => {
    const { result } = renderHook(() => useAnswerTimer());
    act(() => {
      jest.advanceTimersByTime(18_000);
    });
    expect(result.current()).toBeGreaterThanOrEqual(18_000);
  });

  it('returns null once the app has left the foreground', () => {
    // From then on the elapsed time is time in a pocket, not time answering.
    const { result } = renderHook(() => useAnswerTimer());
    act(() => listener?.('background'));
    act(() => listener?.('active'));
    expect(result.current()).toBeNull();
  });

  it('counts a brief inactive state as an interruption too', () => {
    // iOS reports `inactive` for the app switcher and incoming calls — both of
    // which are time not spent on the question.
    const { result } = renderHook(() => useAnswerTimer());
    act(() => listener?.('inactive'));
    expect(result.current()).toBeNull();
  });
});
