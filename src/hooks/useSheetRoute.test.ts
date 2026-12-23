const mockNavigation = {
  goBack: jest.fn(),
  navigate: jest.fn(),
  dispatch: jest.fn(),
  canGoBack: jest.fn(() => true),
};
let mockRoutes: { key: string; name: string }[];
jest.mock('@react-navigation/native', () => ({
  StackActions: jest.requireActual('@react-navigation/native').StackActions,
  StackRouter: jest.requireActual('@react-navigation/native').StackRouter,
  useNavigation: () => mockNavigation,
  useNavigationState: (select: (s: unknown) => unknown) =>
    select({ key: 'stack', routes: mockRoutes }),
  useRoute: () => ({ key: 'task' }),
}));

import { StackRouter } from '@react-navigation/native';
import { act, renderHook } from '@testing-library/react-native';

import { useSheetRoute } from './useSheetRoute';

const tabs = { key: 'tabs', name: 'Tabs' };
const task = { key: 'task', name: 'TaskDetail' };

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockNavigation.canGoBack.mockReturnValue(true);
  mockRoutes = [tabs, task];
});
afterEach(() => {
  jest.useRealTimers();
});

describe('useSheetRoute', () => {
  it('slides away before it goes back, once', () => {
    const { result } = renderHook(() => useSheetRoute());
    expect(result.current.visible).toBe(true);
    act(() => {
      result.current.close();
      result.current.close();
    });
    expect(result.current.visible).toBe(false);
    expect(mockNavigation.goBack).not.toHaveBeenCalled();
    act(() => void jest.runAllTimers());
    expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);
  });

  it('goes to Tasks when there is nothing to go back to', () => {
    mockNavigation.canGoBack.mockReturnValue(false);
    const { result } = renderHook(() => useSheetRoute());
    act(() => result.current.close());
    act(() => void jest.runAllTimers());
    expect(mockNavigation.goBack).not.toHaveBeenCalled();
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Tabs', { screen: 'Tasks' });
  });

  it('takes itself out, not what opened over it while it was closing', () => {
    const { result, rerender } = renderHook(() => useSheetRoute());
    act(() => result.current.close());
    mockRoutes = [tabs, task, { key: 'player', name: 'RoutinePlayer' }];
    rerender({});
    act(() => void jest.runAllTimers());
    expect(mockNavigation.goBack).not.toHaveBeenCalled();

    // What the real stack does with it.
    const names = ['Tabs', 'TaskDetail', 'RoutinePlayer'];
    const after = StackRouter({}).getStateForAction(
      {
        stale: false,
        type: 'stack',
        key: 'stack',
        index: 2,
        routeNames: names,
        preloadedRoutes: [],
        routes: mockRoutes,
      },
      mockNavigation.dispatch.mock.calls[0][0],
      { routeNames: names, routeParamList: {}, routeGetIdList: {} },
    );
    expect(after?.routes.map((r) => r.name)).toEqual(['Tabs', 'RoutinePlayer']);
  });

  it('hides under a full screen opened over it, and stays under another tray', () => {
    const { result, rerender } = renderHook(() => useSheetRoute());
    mockRoutes = [tabs, task, { key: 'edit', name: 'RoutineBuilder' }];
    rerender({});
    expect(result.current.visible).toBe(true);
    mockRoutes = [tabs, task, { key: 'player', name: 'RoutinePlayer' }];
    rerender({});
    expect(result.current.visible).toBe(false);
    mockRoutes = [tabs, task];
    rerender({});
    expect(result.current.visible).toBe(true);
  });
});
