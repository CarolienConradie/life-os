import { render } from '@testing-library/react-native';
import React from 'react';
import { Platform, StyleSheet, Text, type ViewStyle } from 'react-native';

import { Pressable } from './Pressable';

/**
 * The web ignores `hitSlop`, so the web app's small controls were only as easy
 * to hit as they were big. The phone app has the real thing and needs no layer.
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

  it('reaches past the control on the web by its hitSlop', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    expect(layers(10)).toEqual([
      { position: 'absolute', top: -10, right: -10, bottom: -10, left: -10 },
    ]);
  });

  it('takes a hitSlop given side by side', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    expect(layers({ top: 4, bottom: 6 })).toEqual([
      { position: 'absolute', top: -4, right: -0, bottom: -6, left: -0 },
    ]);
  });

  it('adds nothing on the web without one, or on the phone', () => {
    expect(layers(10)).toEqual([]);
    jest.replaceProperty(Platform, 'OS', 'web');
    expect(layers()).toEqual([]);
  });
});
