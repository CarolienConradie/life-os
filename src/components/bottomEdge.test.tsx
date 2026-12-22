import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { render, screen } from '@testing-library/react-native';
import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { spacing } from '@/constants/theme';

import { Screen } from './Screen';
import { SheetOrModal } from './SheetOrModal';

// An iPhone 15 Pro Max, whose home indicator takes the bottom 34pt.
const phone = {
  frame: { x: 0, y: 0, width: 430, height: 932 },
  insets: { top: 59, right: 0, bottom: 34, left: 0 },
};

const onPhone = (ui: React.ReactElement, insets = phone.insets) =>
  render(<SafeAreaProvider initialMetrics={{ ...phone, insets }}>{ui}</SafeAreaProvider>);

const contentPadding = () =>
  StyleSheet.flatten(screen.UNSAFE_getByType(ScrollView).props.contentContainerStyle).paddingBottom;

describe('a scrolling screen', () => {
  it('scrolls under the home indicator, and can be scrolled clear of it', () => {
    onPhone(
      <Screen scroll>
        <Text>History</Text>
      </Screen>,
    );
    // Padding the frame instead cuts the content off 34pt above the edge.
    expect(screen.UNSAFE_getByType(SafeAreaView).props.edges.bottom).toBe('off');
    expect(contentPadding()).toBe(spacing['2xl'] + 34);
  });

  it('leaves the home indicator to the tab bar inside the tabs', () => {
    onPhone(
      <BottomTabBarHeightContext.Provider value={98}>
        <Screen scroll>
          <Text>Today</Text>
        </Screen>
      </BottomTabBarHeightContext.Provider>,
    );
    expect(contentPadding()).toBe(spacing['2xl']);
  });
});

describe('a bottom sheet', () => {
  const sheet = (
    <SheetOrModal visible onClose={() => {}} title="Coding video">
      <Text>Open</Text>
    </SheetOrModal>
  );
  const sheetPadding = () => StyleSheet.flatten(screen.getByTestId('sheet').props.style);

  it('reaches the bottom of the screen, with its last row above the home indicator', () => {
    onPhone(sheet);
    expect(sheetPadding().paddingBottom).toBe(34);
    expect(screen.UNSAFE_queryAllByType(SafeAreaView)).toHaveLength(0);
  });

  it('keeps its own padding on a phone with a home button', () => {
    onPhone(sheet, { top: 20, right: 0, bottom: 0, left: 0 });
    expect(sheetPadding().paddingBottom).toBe(spacing.sm);
  });
});
