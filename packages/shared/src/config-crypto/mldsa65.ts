/**
 * ML-DSA-65 signatures (FIPS 204, pure mode), the post-quantum replacement for every Ed25519 signature the account, the signer Worker, the CLI and renet exchange (agent/plans/PLAN-post-quantum.md S6, box PQ2).
 *
 * - One FIPS 204 context string per purpose (`MLDSA_CONTEXTS`), so a signature made for one purpose never verifies for another: a subscription blob is refused as a repo licence even though both are base64 JSON signed over the base64 text.
 * - The key id is the first 16 hex characters of SHA-256("ML-DSA-65" || raw public key) (`mldsaKeyId`), the same 16-hex shape as the Ed25519 fingerprint, so a stored `publicKeyId` column holds either; the domain prefix keeps the two id spaces apart.
 * - The key id is carried inside the signed payload: a signed JSON payload holds a top-level `keyId` member naming the signing key (`withPayloadKeyId`, `payloadKeyIdHolds`), the same member renet's `pqsig.PayloadKeyIDField` reads. The detached `publicKeyId` a blob carries in the clear only picks the key; a verifier also requires the payload's `keyId` to be that key's id. The message itself is signed as is, under the purpose's context, exactly as Go's `mldsa.Verify(pub, msg, sig, &Options{Context})` checks it.
 * - A private key is stored and moved only as its 32-byte seed (`raw-seed`), never PKCS#8. Public keys travel as the raw 1952-byte encoding (`raw-public`), base64.
 *
 * Runs wherever WebCrypto has ML-DSA-65: Node 26.10+, workerd with `webcrypto_modern_algorithms`, Chromium 155+. Go's `crypto/mldsa` with `Options{Context}` verifies the same bytes.
 */

import { pqSubtle } from './pq-subtle.js';

export const MLDSA65_ALGORITHM = 'ML-DSA-65';
export const MLDSA65_SEED_BYTES = 32;
export const MLDSA65_PUBLIC_KEY_BYTES = 1952;
export const MLDSA65_SIGNATURE_BYTES = 3309;
/** The Ed25519 signature length; a verifier accepting both algorithms during the cutover window tells them apart by key, and refuses a length that matches neither. */
export const ED25519_SIGNATURE_BYTES = 64;

/** The signature algorithms a verifier accepts between cutover steps 2 and 6; ML-DSA-65 alone afterwards (PQ13). */
export type SignatureAlgorithm = 'Ed25519' | 'ML-DSA-65';

/** Every signing purpose and its FIPS 204 context string (S6). */
export const MLDSA_CONTEXTS = {
  repoLicence: 'rediacc/repo-licence/v1',
  subscription: 'rediacc/subscription/v1',
  delegation: 'rediacc/delegation/v1',
  vscodeToken: 'rediacc/vscode-token/v1',
  advisory: 'rediacc/advisory/v1',
  executorCert: 'rediacc/executor-cert/v1',
  report: 'rediacc/report/v1',
  bundle: 'rediacc/bundle/v1',
  model: 'rediacc/model/v1',
  auditSpool: 'rediacc/audit-spool/v1',
  configEntry: 'rediacc/config-entry/v1',
} as const;

export type MldsaPurpose = keyof typeof MLDSA_CONTEXTS;

const encoder = new TextEncoder();
const KEY_ID_DOMAIN = encoder.encode(MLDSA65_ALGORITHM);

function bytes(view: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(view.length));
  out.set(view);
  return out;
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function toBase64(view: Uint8Array): string {
  let binary = '';
  for (const b of view) binary += String.fromCharCode(b);
  return btoa(binary);
}

function algorithm(purpose: MldsaPurpose): { name: string; context: Uint8Array<ArrayBuffer> } {
  return { name: MLDSA65_ALGORITHM, context: bytes(encoder.encode(MLDSA_CONTEXTS[purpose])) };
}

/** The key id of a raw ML-DSA-65 public key: lowercase hex of SHA-256("ML-DSA-65" || key), first 8 bytes. */
export async function mldsaKeyId(rawPublicKey: Uint8Array): Promise<string> {
  if (rawPublicKey.length !== MLDSA65_PUBLIC_KEY_BYTES)
    throw new Error(`invalid ML-DSA-65 public key: ${rawPublicKey.length} bytes`);
  const input = new Uint8Array(KEY_ID_DOMAIN.length + rawPublicKey.length);
  input.set(KEY_ID_DOMAIN);
  input.set(rawPublicKey, KEY_ID_DOMAIN.length);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
  let hex = '';
  for (let i = 0; i < 8; i++) hex += (digest[i] as number).toString(16).padStart(2, '0');
  return hex;
}

/** The JSON member that names the signing key inside a signed JSON payload (renet `pqsig.PayloadKeyIDField`). */
export const PAYLOAD_KEY_ID_FIELD = 'keyId';

/** A JSON object with `keyId` set to the signing key's id, for an ML-DSA-65 payload. A value that is not a plain object is refused: only an object can carry the member. */
export function withPayloadKeyId(value: unknown, keyId: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('an ML-DSA-65 payload must be a JSON object');
  return { ...value, [PAYLOAD_KEY_ID_FIELD]: keyId };
}

/** Whether a payload's JSON names `keyId` as its top-level `keyId` member. Unparseable JSON, a non-object or a missing or other id answers false. */
export function payloadKeyIdHolds(payloadJson: string, keyId: string): boolean {
  try {
    const value: unknown = JSON.parse(payloadJson);
    return (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      (value as Record<string, unknown>)[PAYLOAD_KEY_ID_FIELD] === keyId
    );
  } catch {
    return false;
  }
}

/** True when a base64 public key decodes to the raw ML-DSA-65 length (an Ed25519 SPKI is 44 bytes, raw 32). */
export function isMldsaPublicKey(publicKeyBase64: string): boolean {
  try {
    return fromBase64(publicKeyBase64).length === MLDSA65_PUBLIC_KEY_BYTES;
  } catch {
    return false;
  }
}

/** A signing key: the private key from its seed, its public half and its key id. */
export interface MldsaSigningKey {
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  /** Raw 1952-byte public key, base64. */
  publicKeyBase64: string;
  keyId: string;
}

/** A verification key and its key id. */
export interface MldsaVerifyKey {
  publicKey: CryptoKey;
  publicKeyBase64: string;
  keyId: string;
}

/** A fresh random 32-byte seed, base64: the whole private key. */
export function generateMldsaSeed(): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(MLDSA65_SEED_BYTES)));
}

/** Imports a private key from its base64 32-byte seed and derives its public half and key id. The private key is not extractable. */
export async function importMldsaSeed(seedBase64: string): Promise<MldsaSigningKey> {
  const seed = fromBase64(seedBase64);
  if (seed.length !== MLDSA65_SEED_BYTES)
    throw new Error(`invalid ML-DSA-65 seed: ${seed.length} bytes`);
  const subtle = pqSubtle();
  const privateKey = await subtle.importKey('raw-seed' as 'raw', seed, MLDSA65_ALGORITHM, false, [
    'sign',
  ]);
  const publicKey = await subtle.getPublicKey(privateKey, ['verify']);
  const raw = new Uint8Array(
    (await subtle.exportKey('raw-public' as 'raw', publicKey)) as ArrayBuffer
  );
  return {
    privateKey,
    publicKey,
    publicKeyBase64: toBase64(raw),
    keyId: await mldsaKeyId(raw),
  };
}

/** Imports a base64 raw ML-DSA-65 public key. */
export async function importMldsaPublicKey(publicKeyBase64: string): Promise<MldsaVerifyKey> {
  const raw = fromBase64(publicKeyBase64);
  if (raw.length !== MLDSA65_PUBLIC_KEY_BYTES)
    throw new Error(`invalid ML-DSA-65 public key: ${raw.length} bytes`);
  const publicKey = await crypto.subtle.importKey(
    'raw-public' as 'raw',
    raw,
    MLDSA65_ALGORITHM,
    true,
    ['verify']
  );
  return { publicKey, publicKeyBase64, keyId: await mldsaKeyId(raw) };
}

/** Signs `message` for `purpose` under `key` (pure ML-DSA-65, hedged, the purpose's context). */
export async function mldsaSign(
  purpose: MldsaPurpose,
  key: Pick<MldsaSigningKey, 'privateKey'>,
  message: Uint8Array
): Promise<Uint8Array> {
  const signature = await crypto.subtle.sign(algorithm(purpose), key.privateKey, bytes(message));
  return new Uint8Array(signature);
}

/** Verifies a signature made for exactly this purpose and key. A wrong length, purpose or message answers false; nothing throws. A JSON payload's `keyId` is the caller's check (`payloadKeyIdHolds`). */
export async function mldsaVerify(
  purpose: MldsaPurpose,
  key: Pick<MldsaVerifyKey, 'publicKey'>,
  message: Uint8Array,
  signature: Uint8Array
): Promise<boolean> {
  if (signature.length !== MLDSA65_SIGNATURE_BYTES) return false;
  try {
    return await crypto.subtle.verify(
      algorithm(purpose),
      key.publicKey,
      bytes(signature),
      bytes(message)
    );
  } catch {
    return false;
  }
}
