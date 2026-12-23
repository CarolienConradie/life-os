import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { Platform, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useOpenSheetsStore } from '@/store/openSheetsStore';
import { useUndoStore } from '@/store/undoStore';
import { confirmDialog } from '@/utils/confirm';

import { ConfirmSheet } from './ConfirmSheet';
import { SheetOrModal } from './SheetOrModal';
import { Toasts } from './Toasts';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const onApp = (children: React.ReactNode) => (
  <SafeAreaProvider initialMetrics={metrics}>
    {children}
    <Toasts />
  </SafeAreaProvider>
);

beforeEach(() => {
  act(() => useUndoStore.getState().dismiss());
});

describe('the undo toast', () => {
  it('is drawn once, by the tray on top', () => {
    const undo = jest.fn();
    const trays = (second: boolean) =>
      onApp(
        <SheetOrModal visible onClose={() => {}} title="Task">
          <SheetOrModal visible={second} onClose={() => {}} title="Edit task">
            <Text>form</Text>
          </SheetOrModal>
        </SheetOrModal>,
      );
    const { rerender } = render(trays(true));
    expect(useOpenSheetsStore.getState().open).toHaveLength(2);
    act(() => useUndoStore.getState().push('Done “Call Sam”', undo));
    expect(screen.getAllByText('Done “Call Sam”')).toHaveLength(1);

    // The one on top closes: the toast is the tray's under it, then the app's.
    rerender(trays(false));
    expect(screen.getAllByText('Done “Call Sam”')).toHaveLength(1);
    rerender(onApp(null));
    expect(useOpenSheetsStore.getState().open).toHaveLength(0);
    fireEvent.press(screen.getByLabelText('Undo'));
    expect(undo).toHaveBeenCalled();
  });
});

describe('a question', () => {
  const os = Platform.OS;
  beforeAll(() => {
    Platform.OS = 'web';
  });
  afterAll(() => {
    Platform.OS = os;
  });
  const ask = () =>
    confirmDialog({
      title: 'Discard your changes?',
      message: 'What you changed here won’t be saved.',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
    });

  it('is asked in the app, and answered by its buttons or by closing it', async () => {
    render(onApp(<ConfirmSheet />));
    for (const [button, reply] of [
      ['Discard', true],
      ['Keep editing', false],
      ['Close', false],
    ] as const) {
      let answer!: Promise<boolean>;
      act(() => {
        answer = ask();
      });
      expect(screen.getByText('Discard your changes?')).toBeTruthy();
      fireEvent.press(
        button === 'Close' ? screen.getByLabelText('Close') : screen.getByText(button),
      );
      await expect(answer).resolves.toBe(reply);
      expect(screen.queryByText('Discard your changes?')).toBeNull();
    }
  });
});
