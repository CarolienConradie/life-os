// The push sender: called every minute by pg_cron, sends whatever reminders
// have come due to every browser their owner has subscribed.
//
// It decides nothing about what to send — the app's reminderScheduler does,
// and uploads the plan (migration 0058). This only claims what is due, encrypts
// it per subscription (./webPush.ts) and posts it, and forgets a subscription
// its push service says is gone.
//
// Dependencies come in, so the app's Jest suite can run it
// (src/services/sendRemindersHandler.test.ts).

import { sendPush, type Vapid } from './webPush.ts';

export interface SendRemindersDeps {
  supabaseUrl: string;
  serviceRoleKey: string;
  vapid: Vapid;
  fetch: typeof fetch;
}

export interface DuePush {
  user_id: string;
  id: string;
  title: string;
  body: string;
  url: string;
  /** The app-icon count for this moment, when the person has the badge on. */
  badge?: number | null;
}

interface Subscription {
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** How long a push service may hold a reminder for a phone that is off. A
 *  nudge for seven o'clock is noise at eleven. */
const TTL_SECONDS = 15 * 60;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function handleSendReminders(
  req: Request,
  deps: SendRemindersDeps,
): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  if (!deps.vapid.publicKey || !deps.vapid.privateKey || !deps.vapid.subject) {
    return json(503, { error: 'VAPID keys are not set' });
  }

  const rest = (path: string, init: RequestInit = {}) =>
    deps.fetch(`${deps.supabaseUrl}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: deps.serviceRoleKey,
        Authorization: `Bearer ${deps.serviceRoleKey}`,
        'Content-Type': 'application/json',
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  const rpc = async (name: string, args: object): Promise<unknown> => {
    const res = await rest(`rpc/${name}`, { method: 'POST', body: JSON.stringify(args) });
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
    return res.json();
  };

  // Only pg_cron holds the token; the database checks it, so this function
  // never keeps a copy to leak.
  const token = req.headers.get('x-send-token');
  if (!token || (await rpc('check_send_reminders_token', { p_token: token })) !== true) {
    return json(401, { error: 'not the scheduler' });
  }

  const due = (await rpc('claim_due_pushes', { p_limit: 500 })) as DuePush[];
  if (due.length === 0) return json(200, { due: 0, sent: 0, gone: 0, failed: 0 });

  const users = [...new Set(due.map((d) => d.user_id))];
  const subsRes = await rest(
    `push_subscriptions?select=user_id,endpoint,p256dh,auth&user_id=in.(${users.join(',')})`,
  );
  if (!subsRes.ok) throw new Error(`push_subscriptions: ${subsRes.status}`);
  const subs = (await subsRes.json()) as Subscription[];

  let sent = 0;
  let failed = 0;
  const gone = new Set<string>();
  const delivered = new Set<string>();
  for (const push of due) {
    for (const sub of subs) {
      if (sub.user_id !== push.user_id || gone.has(sub.endpoint)) continue;
      try {
        const status = await sendPush(
          sub,
          {
            title: push.title,
            body: push.body,
            url: push.url,
            tag: push.id,
            ...(typeof push.badge === 'number' && { badge: push.badge }),
          },
          deps.vapid,
          { ttl: TTL_SECONDS, fetch: deps.fetch },
        );
        if (status >= 200 && status < 300) {
          sent += 1;
          delivered.add(sub.endpoint);
        } else if (status === 404 || status === 410) {
          gone.add(sub.endpoint);
        } else {
          failed += 1;
        }
      } catch {
        // One unreachable push service must not stop the rest.
        failed += 1;
      }
    }
  }

  const list = (endpoints: Set<string>) =>
    [...endpoints].map((e) => `"${e.replace(/"/g, '\\"')}"`).join(',');
  if (gone.size > 0) {
    await rest(`push_subscriptions?endpoint=in.(${encodeURIComponent(list(gone))})`, {
      method: 'DELETE',
    });
  }
  if (delivered.size > 0) {
    await rest(`push_subscriptions?endpoint=in.(${encodeURIComponent(list(delivered))})`, {
      method: 'PATCH',
      body: JSON.stringify({ last_sent_at: new Date().toISOString() }),
    });
  }

  return json(200, { due: due.length, sent, gone: gone.size, failed });
}
