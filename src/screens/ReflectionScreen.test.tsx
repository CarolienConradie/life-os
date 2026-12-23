jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));
const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: mockGoBack, canGoBack: () => true, navigate: mockNavigate }),
  useNavigationState: (select: (s: unknown) => unknown) =>
    select({ routes: [{ key: 'k', name: 'Reflection' }] }),
  useRoute: () => ({ key: 'k', params: undefined }),
}));
jest.mock('@/hooks/useCompletionFeedback', () => ({
  useCompletionFeedback: () => ({ fire: jest.fn() }),
}));

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { useDayContextStore } from '@/store/dayContextStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import type { MorningEntry, Reflection } from '@/types';

import { ReflectionScreen } from './ReflectionScreen';

const TODAY = '2026-12-10';
const INTENTION_QUESTION = 'Did you live according to your intention?';

beforeAll(() => {
  jest.useFakeTimers({
    now: new Date(`${TODAY}T21:00:00`),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});
afterAll(() => {
  jest.useRealTimers();
});
beforeEach(() => {
  mockGoBack.mockClear();
  useMorningStore.setState({ entries: [], loaded: true });
  useReflectionStore.setState({ reflections: [], loaded: true });
  useDayContextStore.setState({ items: [], loaded: true });
});

const morningWith = (dailyIntention: string) =>
  ({
    id: 'morn_1',
    userId: 'local',
    date: TODAY,
    gratitudeList: [],
    affirmationsUsed: [],
    customAffirmations: [],
    dailyIntention,
    createdAt: `${TODAY}T07:00:00.000Z`,
    updatedAt: `${TODAY}T07:00:00.000Z`,
  }) as MorningEntry;

const todays = () => useReflectionStore.getState().reflections.find((r) => r.date === TODAY);

describe('the evening reflection', () => {
  it('does not ask about an intention on a day none was set', () => {
    useMorningStore.setState({ entries: [morningWith('   ')], loaded: true });
    render(<ReflectionScreen />);
    expect(screen.getByText("Today's review")).toBeTruthy();
    expect(screen.queryByText(INTENTION_QUESTION)).toBeNull();
  });

  it('asks when the morning set one, and saves the answer with the rest', async () => {
    useMorningStore.setState({ entries: [morningWith('calm')], loaded: true });
    render(<ReflectionScreen />);

    expect(screen.getByText(INTENTION_QUESTION)).toBeTruthy();
    fireEvent.press(screen.getByText('Somewhat'));
    fireEvent.changeText(screen.getByPlaceholderText('One thing is enough'), 'Shipped it');
    fireEvent.press(screen.getByText('Continue'));

    fireEvent.changeText(screen.getByPlaceholderText('A small win'), 'Ran 5k');
    fireEvent.changeText(
      screen.getByPlaceholderText('Something you would do differently, or again'),
      'Start earlier',
    );
    fireEvent.press(screen.getByText('Continue'));

    fireEvent.changeText(
      screen.getByPlaceholderText('Anything you want to remember'),
      'Call the bank',
    );
    fireEvent.press(screen.getByText('Complete reflection'));
    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());

    const saved = todays()!;
    expect(saved.intentionLived).toBe('partly');
    expect(saved.wentWell).toBe('Shipped it');
    // The two empty gratitude rows are dropped, not saved as blanks.
    expect(saved.gratitude).toEqual(['Ran 5k']);
    expect(saved.learned).toBe('Start earlier');
    expect(saved.tomorrowNotes).toBe('Call the bank');
  });

  it('keeps a tag on the day even when the reflection is closed half-way', async () => {
    render(<ReflectionScreen />);
    fireEvent.press(screen.getByText('Continue'));
    fireEvent.press(screen.getByText('Continue'));

    fireEvent.press(screen.getByLabelText('Unwell'));
    await waitFor(() =>
      expect(useDayContextStore.getState().items.map((c) => [c.date, c.kind])).toEqual([
        [TODAY, 'illness'],
      ]),
    );
    fireEvent.press(screen.getByLabelText('Close'));
    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
    expect(todays()).toBeUndefined();
    expect(useDayContextStore.getState().items).toHaveLength(1);
  });

  it('opens on a reflection already written and offers to update it', async () => {
    useReflectionStore.setState({
      reflections: [
        {
          id: 'refl_1',
          userId: 'local',
          date: TODAY,
          intentionLived: null,
          wentWell: 'A quiet morning',
          challenged: '',
          learned: '',
          gratitude: [],
          createdAt: `${TODAY}T20:00:00.000Z`,
          updatedAt: `${TODAY}T20:00:00.000Z`,
        } as Reflection,
      ],
      loaded: true,
    });
    render(<ReflectionScreen />);
    expect(screen.getByDisplayValue('A quiet morning')).toBeTruthy();

    fireEvent.press(screen.getByText('Continue'));
    fireEvent.press(screen.getByText('Continue'));
    fireEvent.press(screen.getByText('Update reflection'));
    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
    expect(useReflectionStore.getState().reflections.filter((r) => r.date === TODAY)).toHaveLength(
      1,
    );
    expect(todays()!.wentWell).toBe('A quiet morning');
  });
});
