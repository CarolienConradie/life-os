import {
  b64urlDecode,
  b64urlEncode,
  encryptPayload,
  sendPush,
  vapidAuthorization,
} from '../../supabase/functions/_shared/webPush';

/**
 * The push sender's crypto, held to the standards it implements rather than
 * to itself: RFC 8291's worked example (Appendix A), byte for byte, and a VAPID
 * token a push service would accept.
 */

// RFC 8291, Appendix A — whitespace in the published values removed.
const RFC = {
  plaintext: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
  asPublic:
    'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic:
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  header:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  ciphertext: '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ',
};

describe('RFC 8291 payload encryption', () => {
  it('reproduces the RFC’s worked example exactly', async () => {
    const message = await encryptPayload(b64urlDecode(RFC.plaintext), RFC.uaPublic, RFC.auth, {
      salt: b64urlDecode(RFC.salt),
      serverPrivate: b64urlDecode(RFC.asPrivate),
      serverPublic: b64urlDecode(RFC.asPublic),
    });
    expect(message.length).toBe(86 + b64urlDecode(RFC.ciphertext).length);
    expect(b64urlEncode(message.slice(0, 86))).toBe(RFC.header);
    expect(b64urlEncode(message.slice(86))).toBe(RFC.ciphertext);
  });

  it('uses a fresh salt and key each time', async () => {
    const p = new TextEncoder().encode('hello');
    const a = await encryptPayload(p, RFC.uaPublic, RFC.auth);
    const b = await encryptPayload(p, RFC.uaPublic, RFC.auth);
    expect(b64urlEncode(a)).not.toBe(b64urlEncode(b));
  });
});

describe('VAPID', () => {
  // A fresh key pair, as `generate-vapid-keys` would make.
  async function vapidKeys() {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    return {
      vapid: {
        publicKey: b64urlEncode(raw),
        privateKey: jwk.d!,
        subject: 'https://carolien-lifeos.vercel.app',
      },
      verifyKey: pair.publicKey,
    };
  }

  it('signs a token for the push service’s origin that its public key verifies', async () => {
    const { vapid, verifyKey } = await vapidKeys();
    const now = Date.UTC(2026, 9, 14, 8, 0);
    const header = await vapidAuthorization(
      'https://fcm.googleapis.com/fcm/send/abc:123',
      vapid,
      now,
    );
    const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
    expect(key).toBe(vapid.publicKey);
    const [h, c, s] = token!.split('.');
    const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(c!)));
    expect(claims).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: now / 1000 + 12 * 3600,
      sub: vapid.subject,
    });
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      verifyKey,
      b64urlDecode(s!),
      new TextEncoder().encode(`${h}.${c}`),
    );
    expect(ok).toBe(true);
  });

  it('posts an encrypted body with the headers a push service requires', async () => {
    const { vapid } = await vapidKeys();
    const calls: { url: string; init: RequestInit }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return { status: 201 } as Response;
    }) as unknown as typeof fetch;
    const status = await sendPush(
      { endpoint: 'https://push.example/sub/1', p256dh: RFC.uaPublic, auth: RFC.auth },
      { title: 'Walk', body: 'When you’re ready.' },
      vapid,
      { fetch: fakeFetch, ttl: 600 },
    );
    expect(status).toBe(201);
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers['Content-Encoding']).toBe('aes128gcm');
    expect(headers.TTL).toBe('600');
    expect(headers.Authorization).toMatch(/^vapid t=.+, k=/);
    // Nothing of the message is readable on the wire.
    const body = calls[0]!.init.body as Uint8Array;
    expect(new TextDecoder().decode(body)).not.toContain('Walk');
  });
});
