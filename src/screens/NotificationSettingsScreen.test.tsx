jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));

let mockSupported = true;
jest.mock('@/services/notifications', () => ({
  notifications: {
    isSupported: () => mockSupported,
    getPermissionStatus: jest.fn(async () => 'granted'),
    ensurePermission: jest.fn(async () => true),
  },
}));

import { render, screen } from '@testing-library/react-native';
import React from 'react';

import { NotificationSettingsScreen } from './NotificationSettingsScreen';

describe('NotificationSettingsScreen', () => {
  it('says plainly that reminders need the phone app, instead of offering switches that do nothing', () => {
    mockSupported = false;
    render(<NotificationSettingsScreen />);

    expect(screen.getByText(/Reminders need the LifeOS app on your phone/)).toBeTruthy();
    expect(screen.queryByText('All reminders')).toBeNull();
  });

  it('shows the reminder settings where notifications can be scheduled', () => {
    mockSupported = true;
    render(<NotificationSettingsScreen />);

    expect(screen.getByText('All reminders')).toBeTruthy();
    expect(screen.queryByText(/Reminders need the LifeOS app on your phone/)).toBeNull();
  });
});
