import { useUndoStore } from './undoStore';

afterEach(() => {
  jest.useRealTimers();
  useUndoStore.getState().dismiss();
});

describe('undoStore', () => {
  it('auto-dismisses after the timeout', () => {
    jest.useFakeTimers();
    useUndoStore.getState().push('Deleted', () => {}, 5000);
    expect(useUndoStore.getState().entry).not.toBeNull();

    jest.advanceTimersByTime(5000);
    expect(useUndoStore.getState().entry).toBeNull();
  });

  it("a replacement toast's own timer survives the previous one (no id collision)", () => {
    jest.useFakeTimers();
    // Same wall-clock ms for both pushes — the old `undo-${Date.now()}` id
    // collided here, so the first timer would dismiss the second toast.
    jest.setSystemTime(1000);
    useUndoStore.getState().push('First', () => {}, 5000);
    useUndoStore.getState().push('Second', () => {}, 5000);

    // First push's timer would have fired at +5000 from t=1000; ensure the
    // second toast is still up because its timer replaced the first.
    jest.advanceTimersByTime(4999);
    expect(useUndoStore.getState().entry?.message).toBe('Second');

    jest.advanceTimersByTime(1);
    expect(useUndoStore.getState().entry).toBeNull();
  });

  it('undo runs the callback once and clears the timer', () => {
    jest.useFakeTimers();
    const onUndo = jest.fn();
    useUndoStore.getState().push('Deleted', onUndo, 5000);

    useUndoStore.getState().undo();
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(useUndoStore.getState().entry).toBeNull();

    // The auto-dismiss timer must have been cancelled — no late second effect.
    jest.advanceTimersByTime(5000);
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('dismiss cancels the pending auto-dismiss timer', () => {
    jest.useFakeTimers();
    useUndoStore.getState().push('Deleted', () => {}, 5000);
    useUndoStore.getState().dismiss();
    expect(useUndoStore.getState().entry).toBeNull();
    // No throw / no resurrection when the old timer would have fired.
    jest.advanceTimersByTime(5000);
    expect(useUndoStore.getState().entry).toBeNull();
  });
});
