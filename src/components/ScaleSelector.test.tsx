import { render, screen } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';

import { ScaleSelector } from './ScaleSelector';

/** The flattened style of a rendered element, whatever shape it was passed in. */
const styleOf = (element: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(element.props.style as never) ?? {}) as { minHeight?: number };

describe('ScaleSelector', () => {
  it('gives every segment a target at least 24px tall', () => {
    // Ten segments sit shoulder to shoulder, so the allowance for small targets
    // that are far apart does not apply: each has to be big enough on its own.
    // The visible bar stays 12px — it is the pressable around it that grows.
    render(<ScaleSelector value={3} onChange={() => {}} label="Energy" />);

    const segments = screen.getAllByRole('button');
    expect(segments).toHaveLength(10);
    for (const segment of segments) {
      expect(styleOf(segment).minHeight ?? 0).toBeGreaterThanOrEqual(24);
    }
  });

  it('still names each segment for a screen reader', () => {
    render(<ScaleSelector value={3} onChange={() => {}} label="Energy" />);
    expect(screen.getByLabelText('Energy 7 of 10')).toBeTruthy();
  });
});
