jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));

const UID = 'user-1';
jest.mock('@/store/currentUser', () => ({ currentUserId: () => UID }));

const mockTaskUpdate = jest.fn(async () => {});
jest.mock('@/store/tasksStore', () => ({
  useTasksStore: { getState: () => ({ update: mockTaskUpdate, tasks: mockTasks }) },
}));
// Declared with `var` so the jest.mock factory, which is hoisted above the
// const declarations, can still see it.
// eslint-disable-next-line no-var
var mockTasks: { id: string; title: string }[] = [];

import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { useConflictLog } from '@/services/conflictLog';
import { useReflectionStore } from '@/store/reflectionStore';

import { ConflictsScreen } from './ConflictsScreen';

const MONDAY = '2026-09-14T09:00:00.000Z';
const THURSDAY = '2026-09-17T09:00:00.000Z';

function seed(over: Record<string, unknown> = {}) {
  useConflictLog.setState({ hydrated: true, conflicts: [] });
  useConflictLog.getState().note({
    entity: 'tasks',
    recordId: 't1',
    userId: UID,
    losingPatch: { title: 'Call the vet', priority: 'high', updatedAt: MONDAY },
    losingEditedAt: MONDAY,
    winningRow: {
      id: 't1',
      title: 'Call the vet back',
      priority: 'high',
      updated_at: THURSDAY,
    },
    winningUpdatedAt: THURSDAY,
    ...over,
  });
}

beforeEach(() => {
  mockTaskUpdate.mockClear();
  useConflictLog.setState({ hydrated: true, conflicts: [] });
});

describe('ConflictsScreen', () => {
  it('says nothing was lost when nothing was', () => {
    render(<ConflictsScreen />);
    expect(screen.getByText('Nothing was overwritten')).toBeTruthy();
  });

  it('shows both versions of the field that actually differed', () => {
    seed();
    render(<ConflictsScreen />);

    // Twice over: once as the card's heading and once as the "Kept" value.
    expect(screen.getAllByText('Call the vet back')).toHaveLength(2);
    expect(screen.getByText('Call the vet')).toBeTruthy(); // the version that lost
    expect(screen.getByText('Title')).toBeTruthy();
    expect(screen.getByText('Yours')).toBeTruthy();
    expect(screen.getByText('Kept')).toBeTruthy();
    // `priority` matched on both sides, so it is not presented as a disagreement.
    expect(screen.queryByText('Priority')).toBeNull();
  });

  it('replays the losing edit through the ordinary store update', async () => {
    seed();
    render(<ConflictsScreen />);

    fireEvent.press(screen.getByLabelText(/Restore your version of/));
    // Flush the awaited update inside the handler.
    await screen.findByText('Nothing was overwritten');

    expect(mockTaskUpdate).toHaveBeenCalledTimes(1);
    const [id, patch] = mockTaskUpdate.mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(id).toBe('t1');
    expect(patch.title).toBe('Call the vet');
    // Re-stamped, or the restore loses the same comparison that created the
    // conflict and the button appears to do nothing.
    expect(String(patch.updatedAt) > THURSDAY).toBe(true);
  });

  it('a restored conflict leaves the list', async () => {
    seed();
    render(<ConflictsScreen />);

    fireEvent.press(screen.getByLabelText(/Restore your version of/));
    await screen.findByText('Nothing was overwritten');

    // Kept in the history, just no longer open.
    expect(useConflictLog.getState().conflicts).toHaveLength(1);
    expect(useConflictLog.getState().conflicts[0]!.restoredAt).toBeTruthy();
  });

  it('keeping what synced drops the conflict and writes nothing', () => {
    seed();
    render(<ConflictsScreen />);

    fireEvent.press(screen.getByLabelText(/Discard your version of/));

    expect(mockTaskUpdate).not.toHaveBeenCalled();
    expect(useConflictLog.getState().conflicts).toHaveLength(0);
    expect(screen.getByText('Nothing was overwritten')).toBeTruthy();
  });

  it('never shows another account’s conflicts', () => {
    seed({ userId: 'someone-else' });
    render(<ConflictsScreen />);
    expect(screen.getByText('Nothing was overwritten')).toBeTruthy();
  });
});

describe('a conflict another device lost reads differently', () => {
  // On the device that lost, "Yours" is right. On the device that *won*, the
  // losing edit came from somewhere else, and calling it "Yours" is a small lie
  // in the one place the screen exists to be truthful. Found by running it.
  function seedShared() {
    useConflictLog.setState({ hydrated: true, conflicts: [] });
    useConflictLog.getState().note({
      entity: 'tasks',
      recordId: 't1',
      userId: UID,
      losingPatch: { title: 'from the other device', updatedAt: MONDAY },
      losingEditedAt: MONDAY,
      winningUpdatedAt: THURSDAY,
      shared: true,
    });
  }

  it('does not claim the lost edit was made here', () => {
    seedShared();
    render(<ConflictsScreen />);

    expect(screen.getByText('Lost')).toBeTruthy();
    expect(screen.queryByText('Yours')).toBeNull();
    expect(screen.getByText(/from another device/)).toBeTruthy();
    expect(screen.getByText(/The lost edit/)).toBeTruthy();
  });

  it('still says "Yours" for a race this device lost itself', () => {
    seed();
    render(<ConflictsScreen />);
    expect(screen.getByText('Yours')).toBeTruthy();
    expect(screen.queryByText('Lost')).toBeNull();
  });
});

describe('an entry kept one to a day', () => {
  // Days before either edit, so in no time zone is an edit made on it too.
  const lost = {
    userId: UID,
    date: '2026-09-10',
    wentWell: 'a walk',
    learned: 'pace myself',
    intentionLived: 'partly',
    note: null,
    recordedAt: MONDAY,
    timezone: 'Africa/Johannesburg',
    createdAt: MONDAY,
  };
  const seedReflection = () =>
    seed({
      entity: 'reflection',
      recordId: '2026-09-10',
      losingPatch: lost,
      winningRow: {
        id: 'r1',
        user_id: UID,
        date: '2026-09-10',
        went_well: 'a long lunch',
        learned: 'pace myself',
        intention_lived: 'yes',
        note: null,
        recorded_at: THURSDAY,
        timezone: 'UTC',
        created_at: THURSDAY,
        updated_at: THURSDAY,
      },
    });

  it('goes by its day, and shows only the answers that differ', () => {
    seedReflection();
    render(<ConflictsScreen />);

    expect(screen.getByText('Reflection')).toBeTruthy();
    expect(screen.getByText(/Sep 10|10 Sep/)).toBeTruthy();
    expect(screen.getByText('What went well')).toBeTruthy();
    expect(screen.getByText('a walk')).toBeTruthy();
    expect(screen.getByText('a long lunch')).toBeTruthy();
    expect(screen.getByText('Somewhat')).toBeTruthy();
    expect(screen.queryByText('What you learned')).toBeNull();
    expect(screen.queryByText(/Timezone|Recorded|Created|User/)).toBeNull();
  });

  it('is restored whole', async () => {
    const restore = jest.fn(async () => {});
    useReflectionStore.setState({ restore });
    seedReflection();
    render(<ConflictsScreen />);

    fireEvent.press(screen.getByLabelText(/Restore your version of/));
    await screen.findByText('Nothing was overwritten');

    expect(restore).toHaveBeenCalledWith(expect.objectContaining(lost));
  });

  it('names the part of the day for a check-in', () => {
    seed({
      entity: 'dailyState',
      recordId: '2026-09-13#evening',
      losingPatch: { eventDate: '2026-09-13', slot: 'evening', mood: 3, selfTrust: 4 },
      winningRow: { event_date: '2026-09-13', slot: 'evening', mood: 7, self_trust: 6 },
    });
    render(<ConflictsScreen />);

    expect(screen.getByText(/, evening$/)).toBeTruthy();
    expect(screen.getByText('Mood')).toBeTruthy();
    expect(screen.getByText('Self-trust')).toBeTruthy();
    expect(screen.queryByText('Slot')).toBeNull();
  });
});
