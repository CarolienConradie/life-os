import { render, screen } from '@testing-library/react-native';
import React from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { DemoBanner } from './DemoBanner';
import { safeEdges } from './safeEdges';

describe('safeEdges', () => {
  it('turns off every edge it is not given', () => {
    // A bare ['top'] left the other three undefined, which web reads as "pad".
    expect(safeEdges('top')).toEqual({ top: 'additive', right: 'off', bottom: 'off', left: 'off' });
  });

  it('turns all four off when given none', () => {
    expect(safeEdges()).toEqual({ top: 'off', right: 'off', bottom: 'off', left: 'off' });
  });
});

describe('DemoBanner', () => {
  // An iPhone 17 home-screen app on an iOS that draws under the status bar.
  const metrics = {
    frame: { x: 0, y: 0, width: 402, height: 874 },
    insets: { top: 62, right: 0, bottom: 34, left: 0 },
  };

  function Insets() {
    const { top, bottom } = useSafeAreaInsets();
    return <Text>{`top ${top} bottom ${bottom}`}</Text>;
  }

  it('clears the status bar itself, so the app under it gets no top inset', () => {
    render(
      <SafeAreaProvider initialMetrics={metrics}>
        <DemoBanner>
          <Insets />
        </DemoBanner>
      </SafeAreaProvider>,
    );
    expect(screen.getByTestId('demo-banner')).toBeTruthy();
    // The bottom stays: the tab bar still has to clear the home indicator.
    expect(screen.getByText('top 0 bottom 34')).toBeTruthy();
  });
});
