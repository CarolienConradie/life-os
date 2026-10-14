const sent: unknown[] = [];
jest.mock('../../supabase/functions/_shared/webPush', () => ({
  sendPush: jest.fn(async (_target: unknown, message: unknown) => {
    sent.push(message);
    return 201;
  }),
}));

import { handleSendReminders } from '../../supabase/functions/_shared/sendRemindersHandler';

/** The icon count a reminder was planned with reaches the device, and a
 *  reminder planned without one carries none. */

const due = [
  { user_id: 'u1', id: 'habit-a', title: 'Walk', body: '', url: '/', badge: 3 },
  { user_id: 'u1', id: 'checkin', title: 'Check in', body: '', url: '/', badge: null },
];

it('passes each reminder’s icon count to the device, and none where it had none', async () => {
  const fetchFn = (async (url: string, init: RequestInit = {}) => {
    const reply = (body: unknown) =>
      ({ ok: true, status: 200, json: async () => body }) as Response;
    if (url.endsWith('check_send_reminders_token')) return reply(true);
    if (url.endsWith('claim_due_pushes')) return reply(due);
    if (url.includes('push_subscriptions') && (init.method ?? 'GET') === 'GET') {
      return reply([{ user_id: 'u1', endpoint: 'https://push.test/p', p256dh: 'k', auth: 'a' }]);
    }
    return reply(null);
  }) as unknown as typeof fetch;

  await handleSendReminders(
    new Request('https://fn.test', { method: 'POST', headers: { 'x-send-token': 't' } }),
    {
      supabaseUrl: 'https://db.test',
      serviceRoleKey: 'srk',
      vapid: { publicKey: 'p', privateKey: 'k', subject: 's' },
      fetch: fetchFn,
    },
  );
  expect(sent).toEqual([
    { title: 'Walk', body: '', url: '/', tag: 'habit-a', badge: 3 },
    { title: 'Check in', body: '', url: '/', tag: 'checkin' },
  ]);
});
