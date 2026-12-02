/**
 * Web Push with WebCrypto only (PLAN-ai-security-fixes-mobile Design J1, box PU1), so the same code
 * runs on Workers, Node and on-premise installs:
 *
 * - VAPID (RFC 8292): an ES256 JWT over `{aud, exp, sub}` signed with the install's P-256 key, sent
 *   as `Authorization: vapid t=<jwt>, k=<public key>`.
 * - Message encryption (RFC 8291 with the RFC 8188 `aes128gcm` content coding): an ephemeral P-256
 *   ECDH against the subscription's `p256dh`, HKDF keyed by its `auth` secret, one AES-128-GCM record.
 *
 * Payloads carry ids only (Design J1): the push service and the device's notification shade see a
 * kind and an id, never repository data. The payload check is a shape check (no spaces or
 * punctuation, a digit in every id), so it keeps free text out; handing it a repository name that
 * happens to look like an id stays the caller's mistake.
 */

/** The Urgency header sent when the caller names none. */
const DEFAULT_URGENCY = 'normal';

/** One browser subscription as `PushSubscription.toJSON()` reports it. */
export interface WebPushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** The install's VAPID key pair: the raw public key (base64url, 65 bytes) and the private JWK. */
export interface VapidKeys {
  publicKey: string;
  privateJwk: JsonWebKey;
}

/** RFC 8291 section 4: the push service accepts at least 4096 octets of body; the header takes 86, the tag 16, the delimiter 1. */
export const WEBPUSH_MAX_PLAINTEXT = 4096 - 86 - 16 - 1;

/** RFC 8292 section 2: the JWT expires within 24 hours. */
const VAPID_MAX_TTL_SECONDS = 24 * 60 * 60;

const RECORD_SIZE = 4096;

const enc = new TextEncoder();

export function toBase64Url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function assertUncompressedP256(raw: Uint8Array, what: string): void {
  if (raw.length !== 65 || raw[0] !== 0x04) {
    throw new Error(`${what} is not an uncompressed P-256 point (65 bytes starting 0x04)`);
  }
}

/** The JWK of a P-256 private key from its raw scalar and its uncompressed public point. */
export function p256PrivateJwk(d: Uint8Array, publicRaw: Uint8Array): JsonWebKey {
  assertUncompressedP256(publicRaw, 'public key');
  return {
    kty: 'EC',
    crv: 'P-256',
    d: toBase64Url(d),
    x: toBase64Url(publicRaw.slice(1, 33)),
    y: toBase64Url(publicRaw.slice(33, 65)),
    ext: true,
  };
}

/** A fresh VAPID key pair, generated once per install and kept by the account server's key store. */
export async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKey: toBase64Url(raw), privateJwk };
}

/** The origin a VAPID JWT is addressed to: the scheme and host of the push endpoint. */
export function vapidAudience(endpoint: string): string {
  return new URL(endpoint).origin;
}

export interface VapidOptions {
  keys: VapidKeys;
  /** A `mailto:` or `https:` contact the push service may use (RFC 8292 section 2.1). */
  subject: string;
  /** Seconds from now until the JWT expires, at most 24 hours (default 12 hours). */
  ttlSeconds?: number;
  now?: Date;
}

/** RFC 8292 section 2.1: a `mailto:` with an address, or an `https:` URL with a host. */
function isVapidSubject(subject: string): boolean {
  if (/^mailto:[^@\s]+@[^@\s]+$/.test(subject)) return true;
  try {
    const url = new URL(subject);
    return url.protocol === 'https:' && url.hostname !== '';
  } catch {
    return false;
  }
}

/** The ES256 VAPID JWT for one push endpoint. */
export async function vapidJwt(endpoint: string, opts: VapidOptions): Promise<string> {
  if (!isVapidSubject(opts.subject)) {
    throw new Error('VAPID subject must be a mailto: address or an https: URL with a host');
  }
  const ttl = Math.min(opts.ttlSeconds ?? 12 * 60 * 60, VAPID_MAX_TTL_SECONDS);
  const nowSec = Math.floor((opts.now ?? new Date()).getTime() / 1000);
  const header = toBase64Url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = toBase64Url(
    enc.encode(
      JSON.stringify({ aud: vapidAudience(endpoint), exp: nowSec + ttl, sub: opts.subject })
    )
  );
  const key = await crypto.subtle.importKey(
    'jwk',
    opts.keys.privateJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  // WebCrypto's ECDSA signature is already the JWS form: r || s, 32 bytes each.
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    enc.encode(`${header}.${claims}`)
  );
  return `${header}.${claims}.${toBase64Url(new Uint8Array(sig))}`;
}

/** The `Authorization` header value of RFC 8292 section 3. */
export async function vapidAuthorization(endpoint: string, opts: VapidOptions): Promise<string> {
  return `vapid t=${await vapidJwt(endpoint, opts)}, k=${opts.keys.publicKey}`;
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number) {
  const key = await crypto.subtle.importKey('raw', ikm as Uint8Array<ArrayBuffer>, 'HKDF', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: salt as Uint8Array<ArrayBuffer>,
      info: info as Uint8Array<ArrayBuffer>,
    },
    key,
    bytes * 8
  );
  return new Uint8Array(bits);
}

/** RFC 8291 section 3.3-3.4: the content encryption key and nonce for one message. */
async function deriveKeys(
  ecdhSecret: Uint8Array,
  authSecret: Uint8Array,
  uaPublic: Uint8Array,
  asPublic: Uint8Array,
  salt: Uint8Array
) {
  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  return { cek, nonce };
}

async function ecdh(privateKey: CryptoKey, publicRaw: Uint8Array): Promise<Uint8Array> {
  const pub = await crypto.subtle.importKey(
    'raw',
    publicRaw as Uint8Array<ArrayBuffer>,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, privateKey, 256)
  );
}

/** Fixed sender key pair and salt: all three or none, so a half-fixed send cannot happen silently. */
export interface FixedEncryptMaterial {
  senderPrivateJwk: JsonWebKey;
  senderPublic: Uint8Array;
  salt: Uint8Array;
}

export interface EncryptOptions {
  /**
   * The RFC 8291 test vector only. Never set it on a send: a reused sender key with a fixed
   * salt repeats the AES-GCM key and nonce across messages. {@link buildWebPushRequest} never
   * passes it.
   */
  testVector?: FixedEncryptMaterial;
}

/**
 * Encrypts one push message for a subscription into an `aes128gcm` body (RFC 8188 header with the
 * sender's public key as the key id, then a single record ending in the 0x02 delimiter).
 */
export async function encryptWebPush(
  plaintext: Uint8Array,
  keys: WebPushSubscription['keys'],
  opts: EncryptOptions = {}
): Promise<Uint8Array<ArrayBuffer>> {
  if (plaintext.length > WEBPUSH_MAX_PLAINTEXT) {
    throw new Error(`push payload is ${plaintext.length} bytes, above ${WEBPUSH_MAX_PLAINTEXT}`);
  }
  const uaPublic = fromBase64Url(keys.p256dh);
  assertUncompressedP256(uaPublic, 'p256dh');
  const authSecret = fromBase64Url(keys.auth);
  if (authSecret.length !== 16) throw new Error('auth secret is not 16 bytes');

  let senderPrivate: CryptoKey;
  let senderPublic: Uint8Array;
  const fixed = opts.testVector;
  if (fixed) {
    senderPrivate = await crypto.subtle.importKey(
      'jwk',
      fixed.senderPrivateJwk,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits']
    );
    senderPublic = fixed.senderPublic;
  } else {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, [
      'deriveBits',
    ])) as CryptoKeyPair;
    senderPrivate = pair.privateKey;
    senderPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  }
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  if (salt.length !== 16) throw new Error('salt is not 16 bytes');

  const secret = await ecdh(senderPrivate, uaPublic);
  const { cek, nonce } = await deriveKeys(secret, authSecret, uaPublic, senderPublic, salt);
  const aes = await crypto.subtle.importKey(
    'raw',
    cek as Uint8Array<ArrayBuffer>,
    'AES-GCM',
    false,
    ['encrypt']
  );
  const record = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce as Uint8Array<ArrayBuffer> },
      aes,
      concat(plaintext, new Uint8Array([0x02]))
    )
  );
  const header = new Uint8Array(16 + 4 + 1 + senderPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = senderPublic.length;
  header.set(senderPublic, 21);
  return concat(header, record);
}

/**
 * Decrypts an `aes128gcm` push body with the receiver's keys: what a browser does on receipt. Used
 * by the tests and the stubbed push service to show what a payload carries.
 */
export async function decryptWebPush(
  body: Uint8Array,
  receiver: { privateJwk: JsonWebKey; publicRaw: Uint8Array; auth: Uint8Array }
): Promise<Uint8Array<ArrayBuffer>> {
  const salt = body.slice(0, 16);
  const idLen = body[20] ?? 0;
  const senderPublic = body.slice(21, 21 + idLen);
  const record = body.slice(21 + idLen);
  const priv = await crypto.subtle.importKey(
    'jwk',
    receiver.privateJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
  const secret = await ecdh(priv, senderPublic);
  const { cek, nonce } = await deriveKeys(
    secret,
    receiver.auth,
    receiver.publicRaw,
    senderPublic,
    salt
  );
  const aes = await crypto.subtle.importKey(
    'raw',
    cek as Uint8Array<ArrayBuffer>,
    'AES-GCM',
    false,
    ['decrypt']
  );
  const padded = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: nonce as Uint8Array<ArrayBuffer> },
      aes,
      record as Uint8Array<ArrayBuffer>
    )
  );
  let end = padded.length - 1;
  while (end >= 0 && padded[end] === 0) end--;
  if (padded[end] !== 0x02) throw new Error('push record lacks the last-record delimiter');
  return padded.slice(0, end);
}

/**
 * The push services browsers subscribe through. The account server POSTs only to these hosts, so a
 * stored subscription cannot turn the server into a request relay toward an internal address.
 */
export const WEBPUSH_HOST_SUFFIXES = [
  'fcm.googleapis.com',
  'push.services.mozilla.com',
  'notify.windows.com',
  'push.apple.com',
] as const;

/** True for an https endpoint on one of {@link WEBPUSH_HOST_SUFFIXES} (the host itself or a subdomain). */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return WEBPUSH_HOST_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`));
}

/** What a push message says: a kind and ids, never repository data (Design J1). */
export interface PushPayload {
  /** e.g. `approval`, `case`, `chat`, `heartbeat`, `test`. */
  type: string;
  /** The id of the approval, case or chat the notification opens. */
  id?: string;
  /** An org id, when the page needs it to open the right workspace. */
  orgId?: string;
}

const PAYLOAD_KEYS = new Set(['type', 'id', 'orgId']);
const PAYLOAD_TYPE = /^[a-z][a-z0-9-]{0,31}$/;
/** An id is an opaque token: it carries a digit, which a plain repository or host name rarely does. */
const PAYLOAD_ID = /^(?=.*\d)[A-Za-z0-9._:-]{1,128}$/;

const payloadPattern = (key: string): RegExp => (key === 'type' ? PAYLOAD_TYPE : PAYLOAD_ID);

/** Serializes a payload, refusing any field other than the kind and ids, and any free-text value. */
export function encodePushPayload(payload: PushPayload): Uint8Array<ArrayBuffer> {
  for (const [k, v] of Object.entries(payload)) {
    if (v === undefined) continue;
    if (!PAYLOAD_KEYS.has(k)) throw new Error(`push payload field "${k}" is not an id field`);
    if (typeof v !== 'string' || !payloadPattern(k).test(v)) {
      throw new Error(`push payload field "${k}" is not an id`);
    }
  }
  return enc.encode(JSON.stringify(payload));
}

export interface PushRequestOptions {
  vapid: VapidOptions;
  /** Seconds the push service keeps an undelivered message (default 24 hours). */
  ttlSeconds?: number;
  urgency?: 'very-low' | 'low' | 'normal' | 'high';
  /** Replaces an undelivered message with the same topic (up to 32 base64url characters). */
  topic?: string;
}

/** The complete POST for one message: endpoint, headers and encrypted body. */
export async function buildWebPushRequest(
  subscription: WebPushSubscription,
  payload: PushPayload,
  opts: PushRequestOptions
): Promise<{
  url: string;
  init: { method: 'POST'; headers: Record<string, string>; body: Uint8Array<ArrayBuffer> };
}> {
  if (!isAllowedPushEndpoint(subscription.endpoint)) {
    throw new Error('push endpoint is not on a known push service');
  }
  const body = await encryptWebPush(encodePushPayload(payload), subscription.keys);
  const headers: Record<string, string> = {
    Authorization: await vapidAuthorization(subscription.endpoint, opts.vapid),
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(opts.ttlSeconds ?? 24 * 60 * 60),
    Urgency: opts.urgency ?? DEFAULT_URGENCY,
  };
  if (opts.topic) {
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(opts.topic)) throw new Error('topic is not base64url');
    headers.Topic = opts.topic;
  }
  return { url: subscription.endpoint, init: { method: 'POST', headers, body } };
}

/** RFC 8030 section 7.3: 404 and 410 mean the subscription is gone and its row is deleted. */
export function isGoneStatus(status: number): boolean {
  return status === 404 || status === 410;
}
