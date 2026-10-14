// Web Push with nothing but WebCrypto: the payload encryption of RFC 8291
// (aes128gcm) and the VAPID signature of RFC 8292.
//
// Written out rather than taken from the `web-push` package, which leans on
// Node's crypto and http modules — not what an edge function runs on. Every
// step here is a WebCrypto call, the same in Deno and in Node, and the app's
// Jest suite holds the encryption to RFC 8291's own worked example
// (src/services/webPush.test.ts), byte for byte.

const enc = new TextEncoder();

/** Bytes on a plain ArrayBuffer, which is what WebCrypto takes. */
type Bytes = Uint8Array<ArrayBuffer>;

export function b64urlDecode(text: string): Bytes {
  const clean = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(clean + '='.repeat((4 - (clean.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function b64urlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

/** A P-256 private key from its raw scalar and its uncompressed public point. */
function importPrivate(d: Bytes, publicPoint: Bytes, use: 'ECDH' | 'ECDSA'): Promise<CryptoKey> {
  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    d: b64urlEncode(d),
    x: b64urlEncode(publicPoint.slice(1, 33)),
    y: b64urlEncode(publicPoint.slice(33, 65)),
    ext: true,
  };
  return crypto.subtle.importKey('jwk', jwk, { name: use, namedCurve: 'P-256' }, false, [
    use === 'ECDH' ? 'deriveBits' : 'sign',
  ]);
}

export interface EncryptOptions {
  /** Fixed only to reproduce a known example; random otherwise. */
  salt?: Bytes;
  /** The sender's one-time key pair, likewise. */
  serverPrivate?: Bytes;
  serverPublic?: Bytes;
}

/**
 * RFC 8291: encrypt `plaintext` for one subscription (its `p256dh` key and
 * `auth` secret, base64url), as a single aes128gcm record with a header.
 */
export async function encryptPayload(
  plaintext: Bytes,
  p256dh: string,
  authSecret: string,
  opts: EncryptOptions = {},
): Promise<Bytes> {
  const uaPublic = b64urlDecode(p256dh);
  const auth = b64urlDecode(authSecret);
  const salt = opts.salt ?? crypto.getRandomValues(new Uint8Array(16));

  let asPrivate: CryptoKey;
  let asPublic: Bytes;
  if (opts.serverPrivate && opts.serverPublic) {
    asPrivate = await importPrivate(opts.serverPrivate, opts.serverPublic, 'ECDH');
    asPublic = opts.serverPublic;
  } else {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits',
    ])) as CryptoKeyPair;
    asPrivate = pair.privateKey;
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  }

  const uaKey = await crypto.subtle.importKey(
    'raw',
    uaPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivate, 256),
  );
  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdf(auth, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  // One record, so the last-record delimiter and no padding.
  const record = concat(plaintext, new Uint8Array([2]));
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, record),
  );

  // Header: salt, record size (4096), key id length, key id (the sender's key).
  const header = new Uint8Array(21 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, ciphertext);
}

export interface Vapid {
  /** base64url, the 65-byte uncompressed point. */
  publicKey: string;
  /** base64url, the 32-byte scalar. */
  privateKey: string;
  /** mailto: or https: — who a push service can contact. */
  subject: string;
}

/** RFC 8292: the Authorization header for one push service, good for 12 hours. */
export async function vapidAuthorization(
  endpoint: string,
  vapid: Vapid,
  now: number = Date.now(),
): Promise<string> {
  const json = (o: object) => b64urlEncode(enc.encode(JSON.stringify(o)));
  const unsigned = `${json({ typ: 'JWT', alg: 'ES256' })}.${json({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now / 1000) + 12 * 3600,
    sub: vapid.subject,
  })}`;
  const key = await importPrivate(
    b64urlDecode(vapid.privateKey),
    b64urlDecode(vapid.publicKey),
    'ECDSA',
  );
  // WebCrypto signs as r‖s, which is exactly what ES256 wants.
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned)),
  );
  return `vapid t=${unsigned}.${b64urlEncode(signature)}, k=${vapid.publicKey}`;
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * Send one message to one subscription; the push service's status comes back.
 * 201 is delivered to the service; 404 and 410 mean the subscription is gone.
 * `ttl` is how long the service may hold it for a phone that is off.
 */
export async function sendPush(
  target: PushTarget,
  message: unknown,
  vapid: Vapid,
  opts: { ttl?: number; fetch?: typeof fetch } = {},
): Promise<number> {
  const body = await encryptPayload(
    enc.encode(JSON.stringify(message)),
    target.p256dh,
    target.auth,
  );
  const res = await (opts.fetch ?? fetch)(target.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuthorization(target.endpoint, vapid),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(opts.ttl ?? 3600),
      Urgency: 'normal',
    },
    body,
  });
  return res.status;
}
