jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock('@/services/sentry', () => ({ captureException: jest.fn() }));
jest.mock('@/utils/confirm', () => ({ confirmDialog: jest.fn(async () => true) }));
jest.mock('@/services/healthService', () => ({
  healthService: {
    list: jest.fn(async () => []),
    link: jest.fn(),
    createKey: jest.fn(async () => 'lifeos_new'),
    removeKey: jest.fn(async () => undefined),
    clear: jest.fn(async () => undefined),
  },
}));

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { healthService } from '@/services/healthService';
import { useAuthStore } from '@/store/authStore';
import { confirmDialog } from '@/utils/confirm';

import { HealthSettingsScreen } from './HealthSettingsScreen';

const service = jest.mocked(healthService);
const link = { createdAt: '2026-12-30T08:00:00Z', lastUsedAt: null, skipped: [] };

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ session: { user: { id: 'u' } } as never });
});

it('makes the key, shows it once, and then waits for the phone', async () => {
  service.link.mockResolvedValueOnce(null).mockResolvedValue(link);
  render(<HealthSettingsScreen />);

  fireEvent.press(await screen.findByText('Make the key'));
  expect(await screen.findByText('lifeos_new')).toBeTruthy();
  expect(await screen.findByText('Waiting for your iPhone')).toBeTruthy();
  expect(confirmDialog).not.toHaveBeenCalled();
});

it('asks before replacing a key that is in use', async () => {
  service.link.mockResolvedValue(link);
  jest.mocked(confirmDialog).mockResolvedValueOnce(false);
  render(<HealthSettingsScreen />);

  fireEvent.press(await screen.findByText('Make a new key'));
  await waitFor(() => expect(confirmDialog).toHaveBeenCalled());
  expect(service.createKey).not.toHaveBeenCalled();
});

it('names what was sent and not used', async () => {
  service.link.mockResolvedValue({
    ...link,
    lastUsedAt: new Date().toISOString(),
    skipped: ['dietary_water', 'stair_speed'],
  });
  render(<HealthSettingsScreen />);

  expect(await screen.findByText(/^Last data arrived today at/)).toBeTruthy();
  expect(screen.getByText('Also sent, and not used: dietary water, stair speed.')).toBeTruthy();
});

it('says so when it cannot check, and when a change fails', async () => {
  service.link.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(link);
  render(<HealthSettingsScreen />);
  fireEvent.press(await screen.findByText('Check again'));

  service.removeKey.mockRejectedValueOnce(new Error('offline'));
  fireEvent.press(await screen.findByText('Disconnect'));
  expect(await screen.findByText(/^That didn’t work/)).toBeTruthy();
});
