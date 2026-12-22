jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock('@/services/sentry', () => ({ captureException: jest.fn() }));

let mockSupported = true;
jest.mock('@/services/notifications', () => ({
  notifications: {
    isSupported: () => mockSupported,
    getPermissionStatus: jest.fn(async () => 'granted'),
    ensurePermission: jest.fn(async () => true),
  },
}));

let mockPushState = 'off';
jest.mock('@/services/pushService', () => ({
  pushService: {
    state: jest.fn(async () => mockPushState),
    enable: jest.fn(async () => 'on'),
    disable: jest.fn(async () => 'off'),
  },
}));

import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';

import { NotificationSettingsScreen } from './NotificationSettingsScreen';

const signIn = (yes: boolean) =>
  useAuthStore.setState({ session: yes ? ({ user: { id: 'u' } } as never) : null });

describe('NotificationSettingsScreen', () => {
  it('on the web, offers this browser for reminders, beside the account’s switches', async () => {
    mockSupported = false;
    mockPushState = 'off';
    signIn(true);
    render(<NotificationSettingsScreen />);

    expect(await screen.findByText('Get reminders on this device')).toBeTruthy();
    expect(screen.getByText('Turn on')).toBeTruthy();
    expect(screen.getByText('All reminders')).toBeTruthy();
  });

  it('says what an iPhone browser tab needs first, and offers no button that cannot work', async () => {
    mockSupported = false;
    mockPushState = 'install-first';
    signIn(true);
    render(<NotificationSettingsScreen />);

    expect(await screen.findByText('Add LifeOS to your Home Screen first')).toBeTruthy();
    expect(screen.queryByText('Turn on')).toBeNull();
  });

  it('asks for an account before offering push', async () => {
    mockSupported = false;
    mockPushState = 'off';
    signIn(false);
    render(<NotificationSettingsScreen />);

    expect(await screen.findByText('Reminders need an account')).toBeTruthy();
    expect(screen.queryByText('Turn on')).toBeNull();
  });

  it('with one message a day, offers no separate check-in or reflection', () => {
    mockSupported = true;
    useSettingsStore.setState({
      reminders: { ...useSettingsStore.getState().reminders, enabled: true, daily: true },
    });
    render(<NotificationSettingsScreen />);

    expect(screen.queryByLabelText('Daily check-in')).toBeNull();
    fireEvent(screen.getByLabelText('One message a day'), 'valueChange', false);
    expect(screen.getByLabelText('Daily check-in')).toBeTruthy();
    expect(screen.getByLabelText('Daily reflection')).toBeTruthy();
  });

  it('keeps the daily summary and the reminders set on tasks as two switches', () => {
    mockSupported = true;
    useSettingsStore.setState({
      reminders: { ...useSettingsStore.getState().reminders, enabled: true },
    });
    render(<NotificationSettingsScreen />);

    expect(screen.getByLabelText('Today’s tasks')).toBeTruthy();
    expect(screen.getByLabelText('Task reminders')).toBeTruthy();
    expect(screen.queryByText('A daily planning nudge')).toBeNull();
  });

  it('shows the reminder settings, and no device card, where notifications are local', () => {
    mockSupported = true;
    render(<NotificationSettingsScreen />);

    expect(screen.getByText('All reminders')).toBeTruthy();
    expect(screen.queryByText('Get reminders on this device')).toBeNull();
  });
});
