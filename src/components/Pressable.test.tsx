import { fireEvent, render, within } from '@testing-library/react-native';
import React from 'react';
import { Platform, StyleSheet, Text, type ViewStyle } from 'react-native';

import { ariaState, Pressable } from './Pressable';

/**
 * The web ignores `hitSlop`, so a small control was only as easy to hit as it
 * was big. The phone app has the real thing and needs no layer.
 */
function layers(hitSlop?: React.ComponentProps<typeof Pressable>['hitSlop']) {
  const { toJSON } = render(
    <Pressable hitSlop={hitSlop}>
      <Text>Done</Text>
    </Pressable>,
  );
  const root = toJSON() as { children: { props: { style?: ViewStyle } }[] | null };
  return (root.children ?? [])
    .map((child) => StyleSheet.flatten(child.props.style) ?? {})
    .filter((style) => style.position === 'absolute');
}

describe('Pressable', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is at least 44px to tap on the web, however small it is drawn', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    expect(layers()).toEqual([
      expect.objectContaining({ minWidth: 44, minHeight: 44, width: 'calc(100% + 0px)' }),
    ]);
  });

  it('reaches past the control by its hitSlop', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    expect(layers(10)).toEqual([
      expect.objectContaining({ width: 'calc(100% + 20px)', height: 'calc(100% + 20px)' }),
    ]);
  });

  it('takes a hitSlop given side by side', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    expect(layers({ top: 4, bottom: 6 })).toEqual([
      { position: 'absolute', top: -4, right: -0, bottom: -6, left: -0 },
    ]);
  });

  it('adds nothing for a packed control that asks for none, or on the phone', () => {
    expect(layers(10)).toEqual([]);
    jest.replaceProperty(Platform, 'OS', 'web');
    expect(layers(0)).toEqual([]);
  });
});

describe('a row that holds controls', () => {
  afterEach(() => jest.restoreAllMocks());

  const row = (onPress: () => void, onTick: () => void) => (
    <Pressable holdsControls accessibilityLabel="Open Water the plants" onPress={onPress}>
      <Pressable accessibilityRole="button" accessibilityLabel="Complete" onPress={onTick}>
        <Text>Done</Text>
      </Pressable>
    </Pressable>
  );

  it('has its own button beside the ones it holds on the web, never around them', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const onPress = jest.fn();
    const onTick = jest.fn();
    const { getByLabelText } = render(row(onPress, onTick));
    const open = getByLabelText('Open Water the plants');
    expect(open.props.accessibilityRole).toBe('button');
    expect(within(open).queryByLabelText('Complete')).toBeNull();
    fireEvent.press(open);
    expect(onPress).toHaveBeenCalledTimes(1);
    fireEvent.press(getByLabelText('Complete'));
    expect(onTick).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is one stop for the Tab key on the web, not two', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const { getByLabelText, UNSAFE_getAllByProps } = render(row(jest.fn(), jest.fn()));
    // react-native-web reads `tabIndex` and ignores `focusable`.
    expect(UNSAFE_getAllByProps({ tabIndex: -1 }).length).toBeGreaterThan(0);
    expect(getByLabelText('Open Water the plants').props.tabIndex).not.toBe(-1);
  });

  it('is one pressable on the phone, as before', () => {
    const onPress = jest.fn();
    const { getAllByLabelText } = render(row(onPress, jest.fn()));
    expect(getAllByLabelText('Open Water the plants')).toHaveLength(1);
  });
});

describe('ariaState', () => {
  beforeEach(() => jest.replaceProperty(Platform, 'OS', 'web'));
  afterEach(() => jest.restoreAllMocks());

  it('says "selected" the way each kind of control says it', () => {
    const accessibilityState = { selected: true };
    expect(ariaState({ accessibilityRole: 'button', accessibilityState })).toEqual({
      'aria-pressed': true,
    });
    expect(ariaState({ accessibilityRole: 'tab', accessibilityState })).toEqual({
      'aria-selected': true,
    });
    expect(ariaState({ accessibilityRole: 'radio', accessibilityState })).toEqual({
      'aria-checked': true,
    });
  });

  it('passes on open, checked and disabled', () => {
    expect(
      ariaState({ accessibilityState: { expanded: false, checked: true, disabled: true } }),
    ).toEqual({ 'aria-expanded': false, 'aria-checked': true, 'aria-disabled': true });
  });

  it('adds nothing on the phone, which reads accessibilityState itself', () => {
    jest.restoreAllMocks();
    expect(ariaState({ accessibilityState: { selected: true } })).toBeNull();
  });
});
