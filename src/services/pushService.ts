import { Platform } from 'react-native';

import { config, isSupabaseConfigured } from '@/constants/config';

import type { PushReminder } from './reminderScheduler';
import { supabase } from './supabase';

/**
 * Web Push on this browser: subscribing it, and uploading the reminder plan the
 * server sends from (migration 0058, supabase/functions/send-reminders).
 *
 * A closed PWA cannot schedule a notification; a push can wake it. iOS allows
 * that only to an app added to the Home Screen (16.4 and later), and every
 * browser only asks permission in answer to a tap — so `enable` is called from
 * one, and asks before anything else is awaited.
 */

export type PushState =
  /** No push here: not the web app, an old browser, or no key configured. */
  | 'unsupported'
  /** iPhone or iPad in a browser tab: push needs the Home Screen app. */
  | 'install-first'
  /** Notifications were refused for this site; only the browser can undo it. */
  | 'blocked'
  | 'off'
  | 'on';

function isIos(): boolean {
  const nav = navigator as Navigator & { maxTouchPoints?: number };
  return (
    /iPad|iPhone|iPod/.test(nav.userAgent) ||
    // iPadOS reports itself as a Mac with a touch screen.
    (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1)
  );
}

function isInstalled(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** The service worker, or null when there is none to wait for (a dev server
 *  never registers one, and `ready` would wait forever). */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000));
  return Promise.race([navigator.serviceWorker.ready, timeout]);
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/** "iPhone · Safari", "Mac · Chrome" — for telling devices apart. */
function deviceLabel(): string {
  const ua = navigator.userAgent;
  const device = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua) || isIos()
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Mac/.test(ua)
          ? 'Mac'
          : /Windows/.test(ua)
            ? 'Windows'
            : 'This device';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  return `${device} · ${browser}`;
}

let lastUploaded: string | null = null;

export const pushService = {
  async state(): Promise<PushState> {
    if (Platform.OS !== 'web' || !isSupabaseConfigured || !config.push.vapidPublicKey) {
      return 'unsupported';
    }
    if (isIos() && !isInstalled()) return 'install-first';
    if (!('PushManager' in window) || !('Notification' in window)) return 'unsupported';
    if (Notification.permission === 'denied') return 'blocked';
    const reg = await registration();
    if (!reg) return 'unsupported';
    const sub = await reg.pushManager.getSubscription();
    return sub && Notification.permission === 'granted' ? 'on' : 'off';
  },

  /** Ask, subscribe this browser and register it with the account. Call it
   *  straight from a tap: permission is asked before anything else waits. */
  async enable(): Promise<PushState> {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
    const reg = await registration();
    if (!reg) return 'unsupported';
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(config.push.vapidPublicKey),
      }));
    const { endpoint, keys } = sub.toJSON();
    if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error('the browser gave no push keys');
    const { error } = await supabase.rpc('save_push_subscription', {
      p_endpoint: endpoint,
      p_p256dh: keys.p256dh,
      p_auth: keys.auth,
      p_device_label: deviceLabel(),
    });
    if (error) throw error;
    return 'on';
  },

  /** Stop pushing to this browser, here and on the account. */
  async disable(): Promise<PushState> {
    const reg = await registration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      const { error } = await supabase
        .from('push_subscriptions')
        .delete()
        .eq('endpoint', sub.endpoint);
      if (error) throw error;
      await sub.unsubscribe();
    }
    return 'off';
  },

  /**
   * Replace the account's push plan with `items`. Skipped when it is exactly
   * what was last uploaded; a failure leaves that unset, so the next change
   * tries again.
   */
  async uploadPlan(items: PushReminder[]): Promise<void> {
    if (!isSupabaseConfigured) return;
    // Offline: nothing to report, and nothing marked as sent — the next change
    // or the next day uploads it.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const body = JSON.stringify(items);
    if (body === lastUploaded) return;
    lastUploaded = null;
    const { error } = await supabase.rpc('replace_push_plan', { p_items: items });
    if (error) throw error;
    lastUploaded = body;
  },
};
