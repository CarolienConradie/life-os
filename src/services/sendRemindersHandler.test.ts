import { handleSendReminders } from '../../supabase/functions/_shared/sendRemindersHandler';
import { b64urlEncode } from '../../supabase/functions/_shared/webPush';

/**
 * The push sender, with the database and the push services faked at the
 * network: what it claims, whom it sends to, and what it forgets.
 */

// A subscription's keys, from RFC 8291's example (any valid pair would do).
const KEYS = {
  p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
};

async function vapid() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
  ])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { publicKey: b64urlEncode(raw), privateKey: jwk.d!, subject: 'https://lifeos.test' };
}

interface World {
  token: string;
  due: { user_id: string; id: string; title: string; body: string; url: string }[];
  subs: { user_id: string; endpoint: string; p256dh: string; auth: string }[];
  /** Push-service status by endpoint; 201 when not listed. */
  status: Record<string, number>;
}

function fakeNetwork(world: World) {
  const calls: { method: string; url: string; body?: string }[] = [];
  const fetchFn = (async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    calls.push({ method, url, body: typeof init.body === 'string' ? init.body : undefined });
    const reply = (status: number, body: unknown = null) =>
      ({ ok: status < 300, status, json: async () => body }) as Response;
    if (url.endsWith('/rpc/check_send_reminders_token')) {
      return reply(200, JSON.parse(String(init.body)).p_token === world.token);
    }
    if (url.endsWith('/rpc/claim_due_pushes')) return reply(200, world.due);
    if (url.includes('/rest/v1/push_subscriptions'))
      return reply(method === 'GET' ? 200 : 204, world.subs);
    return reply(world.status[url] ?? 201);
  }) as unknown as typeof fetch;
  return { fetchFn, calls };
}

const request = (token?: string) =>
  new Request('https://fn.test/send-reminders', {
    method: 'POST',
    headers: token ? { 'x-send-token': token } : {},
  });

describe('the push sender', () => {
  const base = (): World => ({
    token: 'tok',
    due: [
      {
        user_id: 'u1',
        id: 'habit-h-2026-10-14',
        title: 'Walk',
        body: 'When you’re ready.',
        url: '/',
      },
    ],
    subs: [
      { user_id: 'u1', endpoint: 'https://push.test/phone', ...KEYS },
      { user_id: 'u1', endpoint: 'https://push.test/laptop', ...KEYS },
      { user_id: 'u2', endpoint: 'https://push.test/someone-else', ...KEYS },
    ],
    status: {},
  });

  it('turns away a call without the scheduler’s token, before claiming anything', async () => {
    const { fetchFn, calls } = fakeNetwork(base());
    const deps = {
      supabaseUrl: 'https://db.test',
      serviceRoleKey: 'srk',
      vapid: await vapid(),
      fetch: fetchFn,
    };
    expect((await handleSendReminders(request(), deps)).status).toBe(401);
    expect((await handleSendReminders(request('wrong'), deps)).status).toBe(401);
    expect(calls.some((c) => c.url.endsWith('claim_due_pushes'))).toBe(false);
  });

  it('sends what is due to every browser of its owner, and no one else’s', async () => {
    const { fetchFn, calls } = fakeNetwork(base());
    const res = await handleSendReminders(request('tok'), {
      supabaseUrl: 'https://db.test',
      serviceRoleKey: 'srk',
      vapid: await vapid(),
      fetch: fetchFn,
    });
    expect(await res.json()).toEqual({ due: 1, sent: 2, gone: 0, failed: 0 });
    const pushed = calls.filter((c) => c.url.startsWith('https://push.test/')).map((c) => c.url);
    expect(pushed).toEqual(['https://push.test/phone', 'https://push.test/laptop']);
  });

  it('forgets a subscription its push service says is gone, and keeps sending to the rest', async () => {
    const world = base();
    world.status['https://push.test/phone'] = 410;
    const { fetchFn, calls } = fakeNetwork(world);
    const res = await handleSendReminders(request('tok'), {
      supabaseUrl: 'https://db.test',
      serviceRoleKey: 'srk',
      vapid: await vapid(),
      fetch: fetchFn,
    });
    expect(await res.json()).toEqual({ due: 1, sent: 1, gone: 1, failed: 0 });
    const deleted = calls.find((c) => c.method === 'DELETE');
    expect(decodeURIComponent(deleted!.url)).toContain('"https://push.test/phone"');
  });

  it('does nothing more when nothing is due', async () => {
    const world = { ...base(), due: [] };
    const { fetchFn, calls } = fakeNetwork(world);
    const res = await handleSendReminders(request('tok'), {
      supabaseUrl: 'https://db.test',
      serviceRoleKey: 'srk',
      vapid: await vapid(),
      fetch: fetchFn,
    });
    expect((await res.json()).due).toBe(0);
    expect(calls.some((c) => c.url.includes('push_subscriptions'))).toBe(false);
  });

  it('refuses to run without VAPID keys rather than fail on every send', async () => {
    const { fetchFn } = fakeNetwork(base());
    const res = await handleSendReminders(request('tok'), {
      supabaseUrl: 'https://db.test',
      serviceRoleKey: 'srk',
      vapid: { publicKey: '', privateKey: '', subject: '' },
      fetch: fetchFn,
    });
    expect(res.status).toBe(503);
  });
});
