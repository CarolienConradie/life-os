const mockRpc = jest.fn();
jest.mock('./supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock('@/constants/config', () => ({
  isSupabaseConfigured: true,
  config: { push: { vapidPublicKey: 'BKey' } },
}));

import { pushService } from './pushService';

const plan = (id: string) => [
  { id, fire_at: '2026-10-14T18:00:00.000Z', title: 'Walk', body: 'When you’re ready.', url: '/' },
];

beforeEach(() => mockRpc.mockReset());

describe('uploading the push plan', () => {
  it('sends a changed plan, and not the same one twice', async () => {
    mockRpc.mockResolvedValue({ error: null });
    await pushService.uploadPlan(plan('a'));
    await pushService.uploadPlan(plan('a'));
    await pushService.uploadPlan(plan('b'));
    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(mockRpc).toHaveBeenLastCalledWith('replace_push_plan', { p_items: plan('b') });
  });

  it('tries again after a failure, rather than taking it as sent', async () => {
    mockRpc.mockResolvedValueOnce({ error: new Error('offline') });
    await expect(pushService.uploadPlan(plan('c'))).rejects.toThrow('offline');
    mockRpc.mockResolvedValueOnce({ error: null });
    await pushService.uploadPlan(plan('c'));
    expect(mockRpc).toHaveBeenCalledTimes(2);
  });
});

describe('push on a phone app', () => {
  it('is not offered: the native app has its own notifications', async () => {
    expect(await pushService.state()).toBe('unsupported');
  });
});
