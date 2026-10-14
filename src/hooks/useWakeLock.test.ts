import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { useWakeLock } from './useWakeLock';

/**
 * Keeping the screen on in focus mode — and saying so when it can't. The
 * browser API is stubbed: the embedded test browser refuses it, and a phone is
 * the only real test of holding it.
 */

type Listener = () => void;

function sentinel() {
  const releaseListeners: Listener[] = [];
  const s = {
    released: false,
    release: jest.fn(async () => {
      s.released = true;
      releaseListeners.forEach((l) => l());
    }),
    addEventListener: (_type: 'release', l: Listener) => {
      releaseListeners.push(l);
    },
  };
  return s;
}

const visibility: Listener[] = [];
const doc = {
  visibilityState: 'visible',
  addEventListener: (_type: string, l: Listener) => visibility.push(l),
  removeEventListener: (_type: string, l: Listener) => {
    const i = visibility.indexOf(l);
    if (i >= 0) visibility.splice(i, 1);
  },
};
const originalOS = Platform.OS;

beforeEach(() => {
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  (globalThis as unknown as { document: typeof doc }).document = doc;
  doc.visibilityState = 'visible';
  visibility.length = 0;
});

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  delete (globalThis as unknown as { document?: unknown }).document;
  delete (navigator as unknown as { wakeLock?: unknown }).wakeLock;
});

function stubWakeLock(request: jest.Mock) {
  (navigator as unknown as { wakeLock: unknown }).wakeLock = { request };
}

describe('useWakeLock', () => {
  it('holds the screen on while active, and lets go when it is not', async () => {
    const s = sentinel();
    stubWakeLock(jest.fn(async () => s));
    const { result, rerender } = renderHook(({ on }: { on: boolean }) => useWakeLock(on), {
      initialProps: { on: true },
    });
    await waitFor(() => expect(result.current).toBe('held'));
    rerender({ on: false });
    expect(s.release).toHaveBeenCalled();
    expect(result.current).toBe('off');
  });

  it('says unavailable when the browser refuses, instead of pretending', async () => {
    stubWakeLock(
      jest.fn(async () => {
        throw new Error('NotAllowedError');
      }),
    );
    const { result } = renderHook(() => useWakeLock(true));
    await waitFor(() => expect(result.current).toBe('unavailable'));
  });

  it('says unavailable where there is no API at all', () => {
    const { result } = renderHook(() => useWakeLock(true));
    expect(result.current).toBe('unavailable');
  });

  it('asks again when the page comes back, since the browser drops it on hide', async () => {
    const first = sentinel();
    const second = sentinel();
    const request = jest.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    stubWakeLock(request);
    const { result } = renderHook(() => useWakeLock(true));
    await waitFor(() => expect(result.current).toBe('held'));

    await act(async () => {
      await first.release(); // the browser drops it as the page hides
    });
    expect(result.current).toBe('off');
    await act(async () => {
      visibility.forEach((l) => l());
    });
    await waitFor(() => expect(result.current).toBe('held'));
    expect(request).toHaveBeenCalledTimes(2);
  });
});
