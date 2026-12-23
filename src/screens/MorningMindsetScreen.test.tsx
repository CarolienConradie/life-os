jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));
const mockGoBack = jest.fn();
let mockParams: { date?: string } | undefined;
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: mockGoBack, canGoBack: () => true, navigate: jest.fn() }),
  useNavigationState: (select: (s: unknown) => unknown) =>
    select({ routes: [{ key: 'k', name: 'MorningMindset' }] }),
  useRoute: () => ({ key: 'k', params: mockParams }),
}));
jest.mock('@/hooks/useCompletionFeedback', () => ({
  useCompletionFeedback: () => ({ fire: jest.fn() }),
}));

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { affirmationPool, INTENTION_SUGGESTIONS } from '@/constants/mindset';
import { useAuthStore } from '@/store/authStore';
import { useMorningStore } from '@/store/morningStore';
import type { MorningEntry } from '@/types';

import { MorningMindsetScreen } from './MorningMindsetScreen';

const TODAY = '2026-12-10';

beforeAll(() => {
  jest.useFakeTimers({
    now: new Date(`${TODAY}T07:30:00`),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});
afterAll(() => {
  jest.useRealTimers();
});
beforeEach(() => {
  mockGoBack.mockClear();
  mockParams = undefined;
  useMorningStore.setState({ entries: [], loaded: true });
  useAuthStore.setState({ profile: null });
});

const saved = (date: string) => useMorningStore.getState().entries.find((e) => e.date === date);

/** Continue through the first two steps and complete the third. */
async function finish() {
  fireEvent.press(screen.getByText('Continue'));
  fireEvent.press(screen.getByText('Continue'));
  fireEvent.press(screen.getByText('Complete morning'));
  await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
}

describe('the morning check-in', () => {
  it('saves what was written, and only the affirmations that were read', async () => {
    render(<MorningMindsetScreen />);

    expect(screen.getByText('Gratitude')).toBeTruthy();
    fireEvent.changeText(screen.getByPlaceholderText('e.g. my health'), ' coffee in the sun ');
    fireEvent.changeText(screen.getByPlaceholderText('e.g. my family'), 'a long walk');
    fireEvent.press(screen.getByText('Continue'));

    // The pool on offer is not what gets recorded: only the ones marked read.
    expect(screen.getByText('Affirmations')).toBeTruthy();
    const pool = affirmationPool([], []);
    expect(pool.length).toBeGreaterThan(1);
    fireEvent.press(screen.getAllByLabelText('Mark as read')[0]!);
    expect(screen.getByLabelText('Marked as read')).toBeTruthy();
    fireEvent.press(screen.getByText('Continue'));

    fireEvent.changeText(screen.getByPlaceholderText('Today, I want to be…'), 'calm');
    fireEvent.changeText(screen.getByPlaceholderText('What matters most?'), 'the proposal');
    fireEvent.press(screen.getByText('Complete morning'));
    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());

    const entry = saved(TODAY)!;
    expect(entry.gratitudeList).toEqual(['coffee in the sun', 'a long walk']);
    expect(entry.affirmationsUsed).toEqual([pool[0]]);
    expect(entry.dailyIntention).toBe('calm');
    expect(entry.todayFocus).toBe('the proposal');
  });

  it('adds and removes an intention word from the suggestions', () => {
    render(<MorningMindsetScreen />);
    fireEvent.press(screen.getByText('Continue'));
    fireEvent.press(screen.getByText('Continue'));

    const [first, second] = INTENTION_SUGGESTIONS;
    fireEvent.press(screen.getByText(first!));
    fireEvent.press(screen.getByText(second!));
    expect(screen.getByDisplayValue(`${first}, ${second}`)).toBeTruthy();

    fireEvent.press(screen.getByText(first!));
    expect(screen.getByDisplayValue(second!)).toBeTruthy();
  });

  it('opens on a morning already written, and saves over it', async () => {
    useMorningStore.setState({
      entries: [
        {
          id: 'morn_1',
          userId: 'local',
          date: TODAY,
          gratitudeList: ['an early start'],
          affirmationsUsed: [],
          customAffirmations: [],
          dailyIntention: 'steady',
          createdAt: `${TODAY}T06:00:00.000Z`,
          updatedAt: `${TODAY}T06:00:00.000Z`,
        } as MorningEntry,
      ],
      loaded: true,
    });
    render(<MorningMindsetScreen />);
    expect(screen.getByDisplayValue('an early start')).toBeTruthy();

    await finish();
    const entries = useMorningStore.getState().entries.filter((e) => e.date === TODAY);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.id).toBe('morn_1');
    expect(entries[0]!.dailyIntention).toBe('steady');
  });

  it('catches up on yesterday when asked to', async () => {
    mockParams = { date: '2026-12-09' };
    render(<MorningMindsetScreen />);
    expect(screen.getByText(/^Catching up · /)).toBeTruthy();

    await finish();
    expect(saved('2026-12-09')).toBeTruthy();
    expect(saved(TODAY)).toBeUndefined();
  });

  it('writes to today when the date asked for is outside the catch-up window', async () => {
    mockParams = { date: '2026-12-01' };
    render(<MorningMindsetScreen />);
    expect(screen.queryByText(/^Catching up · /)).toBeNull();

    await finish();
    expect(saved(TODAY)).toBeTruthy();
    expect(saved('2026-12-01')).toBeUndefined();
  });
});
