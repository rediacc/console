/**
 * The check of a passkey's signature without the account server's word (deleting over MCP, S2). The browser keeps the
 * key that signed when a connection was made; the executor verifies a delete under that key alone.
 *
 * WebAuthn Level 2, 7.2: the signature covers `authenticatorData || SHA-256(clientDataJSON)`. The counter is left to
 * the account server, which stores it; a synced passkey reports none.
 */

/** The COSE algorithms our registration offers. */
export const PASSKEY_ALGORITHMS = { ES256: -7, RS256: -257 } as const;
export type PasskeyAlgorithm = keyof typeof PASSKEY_ALGORITHMS;

export interface PasskeyVerifyKey {
  /** base64url, as the assertion names it. */
  credentialId: string;
  algorithm: PasskeyAlgorithm;
  /** The public key as base64url of its SPKI form. */
  spki: string;
  rpId: string;
  origin: string;
}

/** Whether a parsed value is such a key; it says nothing about whether the key is a good one. */
export function isPasskeyVerifyKey(value: unknown): value is PasskeyVerifyKey {
  if (typeof value !== 'object' || value === null) return false;
  const key = value as Record<string, unknown>;
  const texts = [key.credentialId, key.spki, key.rpId, key.origin];
  const named = key.algorithm === 'ES256' || key.algorithm === 'RS256';
  return named && texts.every((text) => typeof text === 'string' && text !== '');
}

export interface SignedAssertion {
  id: string;
  response: { clientDataJSON: string; authenticatorData: string; signature: string };
}

export type SignatureRefusal =
  | 'malformed'
  | 'other-credential'
  | 'other-challenge'
  | 'other-origin'
  | 'not-verified-person'
  | 'signature';

const IMPORT = {
  ES256: { name: 'ECDSA', namedCurve: 'P-256' },
  RS256: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
} as const;
const VERIFY = {
  ES256: { name: 'ECDSA', hash: 'SHA-256' },
  RS256: { name: 'RSASSA-PKCS1-v1_5' },
} as const;

type Bytes = Uint8Array<ArrayBuffer>;
const FLAG_PRESENT = 0x01;
const FLAG_VERIFIED = 0x04;
const RP_HASH_BYTES = 32;
const MIN_AUTHENTICATOR_DATA = 37;

function bytesOf(text: string): Bytes {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('not base64url');
  const raw = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

const sha256 = async (data: Bytes): Promise<Bytes> =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', data));

const same = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, at) => byte === b[at]);

/** One INTEGER of a DER ECDSA signature as 32 bytes, and where the next one starts. */
function derInteger(der: Uint8Array, at: number): { value: Uint8Array; next: number } {
  const length = der[at + 1] ?? 0;
  const start = at + 2;
  const next = start + length;
  if (der[at] !== 0x02 || length === 0 || length > 33 || next > der.length) {
    throw new Error('not a DER integer');
  }
  let digits = der.subarray(start, next);
  if (digits[0] !== undefined && digits[0] >= 0x80) throw new Error('a negative integer');
  while (digits.length > 1 && digits[0] === 0) digits = digits.subarray(1);
  if (digits.length > 32) throw new Error('too long for P-256');
  const value = new Uint8Array(32);
  value.set(digits, 32 - digits.length);
  return { value, next };
}

/** WebAuthn signs ES256 in DER; Web Crypto reads r and s of 32 bytes each. */
export function rawFromDer(der: Uint8Array): Bytes {
  if (der[0] !== 0x30 || der[1] !== der.length - 2) throw new Error('not a DER signature');
  const r = derInteger(der, 2);
  const s = derInteger(der, r.next);
  if (s.next !== der.length) throw new Error('bytes after the signature');
  const raw = new Uint8Array(64);
  raw.set(r.value, 0);
  raw.set(s.value, 32);
  return raw;
}

interface Parsed {
  client: { type?: unknown; challenge?: unknown; origin?: unknown; crossOrigin?: unknown };
  clientBytes: Bytes;
  data: Bytes;
  signature: Bytes;
}

/** Both options, because the types of a Worker ask for both. */
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });

function parsed({ response }: SignedAssertion): Parsed | undefined {
  try {
    const clientBytes = bytesOf(response.clientDataJSON);
    const client = JSON.parse(UTF8.decode(clientBytes));
    const data = bytesOf(response.authenticatorData);
    const signature = bytesOf(response.signature);
    if (client === null || typeof client !== 'object' || data.length < MIN_AUTHENTICATOR_DATA) {
      return undefined;
    }
    return { client, clientBytes, data, signature };
  } catch {
    return undefined;
  }
}

/** Why the signed facts are not the expected ones, before the signature itself; undefined when they are. */
async function factsRefusal(
  { client, data }: Parsed,
  key: PasskeyVerifyKey,
  challenge: string
): Promise<SignatureRefusal | undefined> {
  if (client.type !== 'webauthn.get') return 'malformed';
  if (client.challenge !== challenge) return 'other-challenge';
  if (client.origin !== key.origin || client.crossOrigin === true) return 'other-origin';
  const rpHash = await sha256(new Uint8Array(new TextEncoder().encode(key.rpId)));
  if (!same(data.subarray(0, RP_HASH_BYTES), rpHash)) return 'other-origin';
  const flags = data[RP_HASH_BYTES] ?? 0;
  const there = (flags & FLAG_PRESENT) !== 0 && (flags & FLAG_VERIFIED) !== 0;
  return there ? undefined : 'not-verified-person';
}

/** Whether `assertion` is a signature of `key` over `challenge` (base64url), by a person the device verified. */
export async function verifyPasskeySignature(
  assertion: SignedAssertion,
  key: PasskeyVerifyKey,
  challenge: string
): Promise<{ ok: true } | { ok: false; why: SignatureRefusal }> {
  if (assertion.id !== key.credentialId) return { ok: false, why: 'other-credential' };
  const facts = parsed(assertion);
  if (!facts) return { ok: false, why: 'malformed' };
  const why = await factsRefusal(facts, key, challenge);
  if (why) return { ok: false, why };
  try {
    const { algorithm } = key;
    const spki = bytesOf(key.spki);
    const publicKey = await crypto.subtle.importKey('spki', spki, IMPORT[algorithm], false, [
      'verify',
    ]);
    const signed = new Uint8Array(facts.data.length + 32);
    signed.set(facts.data);
    signed.set(await sha256(facts.clientBytes), facts.data.length);
    const signature = algorithm === 'ES256' ? rawFromDer(facts.signature) : facts.signature;
    const good: boolean = await crypto.subtle.verify(
      VERIFY[algorithm],
      publicKey,
      signature,
      signed
    );
    return good ? { ok: true } : { ok: false, why: 'signature' };
  } catch {
    return { ok: false, why: 'signature' };
  }
}
