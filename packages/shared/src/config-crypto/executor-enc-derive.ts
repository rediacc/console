/**
 * The executor's encryption key (PLAN-config-unlock-security Design E6): an X25519 key a browser
 * seals a user-approved slice to, so an executor runs unattended work on that slice and never on
 * the CEK.
 *
 * The key is derived from the executor's identity key, so every instance holding one identity
 * holds the same encryption key across restarts, no second secret is deployed, and rotating the
 * identity rotates it:
 *
 *   x25519 private = HKDF-SHA256(Ed25519 seed, salt = empty, info = 'rediacc-executor-encryption-key-v1')
 *
 * The identity key then signs the public half (executor-enc-key.ts), so a client trusts it through
 * the same pinned key or company certificate chain that vouches for a session offer.
 */

import { fromBase64, toBase64 } from './aes.js';

const ENCRYPTION_KEY_INFO = new TextEncoder().encode('rediacc-executor-encryption-key-v1');

/** DER prefix of an X25519 PKCS8 private key, before its 32 raw bytes. */
const X25519_PKCS8_PREFIX = Uint8Array.from([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20,
]);
/** DER prefix of an X25519 SPKI public key, before its 32 raw bytes. */
const X25519_SPKI_PREFIX = Uint8Array.from([
  0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x03, 0x21, 0x00,
]);

function buf(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function withPrefix(prefix: Uint8Array, raw: Uint8Array): Uint8Array {
  const out = new Uint8Array(prefix.length + raw.length);
  out.set(prefix);
  out.set(raw, prefix.length);
  return out;
}

function base64UrlToBytes(value: string): Uint8Array {
  const b64 = value.replaceAll('-', '+').replaceAll('_', '/');
  return fromBase64(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
}

/** An executor's encryption key: the private half for opening, the public half (base64 SPKI) to publish. */
export interface ExecutorEncryptionKeyPair {
  privateKey: CryptoKey;
  publicKeySpki: string;
}

/** The base64 SPKI of a raw 32-byte X25519 public key. */
export function x25519SpkiOf(rawPublic: Uint8Array): string {
  return toBase64(withPrefix(X25519_SPKI_PREFIX, rawPublic));
}

/**
 * Derive the encryption key pair from the 32-byte Ed25519 seed of an identity key (the JWK `d`,
 * base64url). The returned private key is non-extractable; the seed and the derived bytes are
 * zeroed.
 */
export async function deriveExecutorEncryptionKey(
  identitySeedB64Url: string
): Promise<ExecutorEncryptionKeyPair> {
  const seed = base64UrlToBytes(identitySeedB64Url);
  if (seed.byteLength !== 32) {
    seed.fill(0);
    throw new Error('An executor identity seed is 32 bytes.');
  }
  const ikm = await crypto.subtle.importKey('raw', buf(seed), 'HKDF', false, ['deriveBits']);
  seed.fill(0);
  const raw = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: new ArrayBuffer(0), info: buf(ENCRYPTION_KEY_INFO) },
      ikm,
      256
    )
  );
  const pkcs8 = withPrefix(X25519_PKCS8_PREFIX, raw);
  raw.fill(0);
  try {
    const extractable = await crypto.subtle.importKey(
      'pkcs8',
      buf(pkcs8),
      { name: 'X25519' },
      true,
      ['deriveBits']
    );
    const jwk = (await crypto.subtle.exportKey('jwk', extractable)) as JsonWebKey;
    if (!jwk.x) throw new Error('The derived X25519 key exported no public half.');
    const privateKey = await crypto.subtle.importKey(
      'pkcs8',
      buf(pkcs8),
      { name: 'X25519' },
      false,
      ['deriveBits']
    );
    return { privateKey, publicKeySpki: x25519SpkiOf(base64UrlToBytes(jwk.x)) };
  } finally {
    pkcs8.fill(0);
  }
}

/** Whether a value is the base64 SPKI of an X25519 public key. */
export function isX25519Spki(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  let bytes: Uint8Array;
  try {
    bytes = fromBase64(value);
  } catch {
    return false;
  }
  return (
    bytes.byteLength === X25519_SPKI_PREFIX.length + 32 &&
    X25519_SPKI_PREFIX.every((b, i) => bytes[i] === b)
  );
}
