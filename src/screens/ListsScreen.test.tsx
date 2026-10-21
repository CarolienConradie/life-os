jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), canGoBack: () => true }),
}));

import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { taskLists } from '@/features/tasks/taskLists';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';

import { ListsScreen } from './ListsScreen';

describe('the lists', () => {
  beforeEach(() => {
    useSettingsStore.setState({
      customTaskCategories: [
        { id: 'errands', label: 'Errands', icon: 'car-outline', color: '#7A8A9B', archived: true },
      ],
    });
    useTasksStore.setState({ tasks: [], loaded: true });
  });

  it('moves a list, opens one, and keeps the archived folded away', () => {
    render(<ListsScreen />);
    expect(screen.queryByLabelText('Move Work up')).toBeNull();
    fireEvent.press(screen.getByLabelText('Move Health up'));
    expect(taskLists(useSettingsStore.getState().customTaskCategories)[0]!.id).toBe('health');

    fireEvent.press(screen.getByLabelText('Personal, 0 open'));
    expect(mockNavigate).toHaveBeenCalledWith('TaskList', { listId: 'personal' });

    expect(screen.queryByLabelText('Errands, 0 open')).toBeNull();
    fireEvent.press(screen.getByLabelText('Archived, 1'));
    expect(screen.getByLabelText('Errands, 0 open')).toBeTruthy();
  });
});
