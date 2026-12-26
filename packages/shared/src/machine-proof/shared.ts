/** Shared constants, errors and wire helpers of the machine proof formats; the public entry is index.ts. */

import { fromBase64, toBase64 } from '../config-crypto/aes.js';
import { ed25519Sign, ed25519Verify } from '../ssh-ca/keys.js';
import { WireFormatError, WireReader, WireWriter } from '../ssh-ca/wire.js';

export const MACHINE_PROOF_VERSION = 1;

export const TURN_TOKEN_DOMAIN = 'rediacc-machine-proof-turn-v1\n';
export const ALLOWANCE_DOMAIN = 'rediacc-machine-proof-allowance-v1\n';
export const HOLDER_SIGNATURE_DOMAIN = 'rediacc-machine-proof-holder-v1\n';
export const COMMAND_DIGEST_DOMAIN = 'rediacc-command-v1\n';

export const TURN_TAG = 'rediacc-turn-v1';
export const ALLOWANCE_TAG = 'rediacc-allowance-v1';
export const HOLDER_TAG = 'rediacc-holder-v1';

/** A turn token lives at most 2 minutes. */
export const TURN_TOKEN_MAX_LIFETIME_SECONDS = 120;
/** A holder signature lives at most 2 minutes. */
export const HOLDER_SIGNATURE_MAX_LIFETIME_SECONDS = 120;
/** An allowance lives at most 30 days, the longest grant. */
export const ALLOWANCE_MAX_LIFETIME_SECONDS = 30 * 24 * 3600;
/** How far a proof's `issuedAt` may lie ahead of the verifier's clock. */
export const CLOCK_SKEW_SECONDS = 60;
/** The class no allowance may carry, nor any `irreversible.<x>` sub-class: an irreversible command always needs a passkey receipt. */
export const IRREVERSIBLE_CLASS = 'irreversible';

export const NONCE_BYTES = 16;
export const ALLOWANCE_ID_BYTES = 16;
const FINGERPRINT_RE = /^SHA256:[A-Za-z0-9+/]{43}$/;
const CLASS_RE = /^[a-z][a-z0-9._-]{0,63}$/;
const REPOSITORY_RE = /^[^\s\p{Cc}]{1,255}$/u;

export type MachineProofErrorCode =
  | 'MALFORMED'
  | 'UNTRUSTED_SIGNER'
  | 'BAD_SIGNATURE'
  | 'WRONG_ORG'
  | 'WRONG_GENERATION'
  | 'WRONG_MACHINE'
  | 'WRONG_COMMAND'
  | 'WRONG_HOLDER'
  | 'WRONG_ALLOWANCE'
  | 'CLASS_NOT_ALLOWED'
  | 'REPOSITORY_NOT_ALLOWED'
  | 'EXPIRED'
  | 'NOT_YET_VALID';

/** Raised for a proof that must not be accepted, or input that must not be signed. */
export class MachineProofError extends Error {
  constructor(
    message: string,
    readonly code: MachineProofErrorCode
  ) {
    super(message);
    this.name = 'MachineProofError';
  }
}

export const encoder = new TextEncoder();

export function ab(data: Uint8Array): ArrayBuffer {
  return data.slice().buffer as ArrayBuffer;
}

export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', ab(data)));
}

export function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.byteLength + b.byteLength);
  out.set(a, 0);
  out.set(b, a.byteLength);
  return out;
}

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function malformed(message: string): MachineProofError {
  return new MachineProofError(message, 'MALFORMED');
}

export function randomBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

/**
 * SHA-256 over the command's argv: `<domain> || uint32(argc) || string(arg)...`. Length prefixes keep
 * `['a', 'bc']` and `['ab', 'c']` apart.
 */
export async function commandDigest(argv: readonly string[]): Promise<Uint8Array> {
  if (argv.length === 0) throw malformed('a command has at least one argument');
  const w = new WireWriter().raw(encoder.encode(COMMAND_DIGEST_DOMAIN)).uint32(argv.length);
  for (const arg of argv) w.string(arg);
  return await sha256(w.finish());
}

// ---- field checks shared by signing and decoding ----

export function checkOrg(orgId: string): void {
  if (typeof orgId !== 'string' || orgId.length === 0 || orgId.length > 255)
    throw malformed('orgId is 1 to 255 characters');
}

export function checkUint(name: string, v: number, max = Number.MAX_SAFE_INTEGER): void {
  if (!Number.isSafeInteger(v) || v < 0 || v > max) throw malformed(`${name} is out of range`);
}

export function checkFixed(name: string, v: Uint8Array, len: number): void {
  if (!(v instanceof Uint8Array) || v.byteLength !== len)
    throw malformed(`${name} is ${len} bytes`);
}

export function checkFingerprint(fp: string): void {
  if (typeof fp !== 'string' || !FINGERPRINT_RE.test(fp))
    throw malformed('a host key fingerprint is SHA256:<43 base64 characters>');
}

export function checkClass(c: string): void {
  if (typeof c !== 'string' || !CLASS_RE.test(c))
    throw malformed(`command class ${JSON.stringify(c)} is malformed`);
}

export function checkRepository(r: string): void {
  if (typeof r !== 'string' || !REPOSITORY_RE.test(r))
    throw malformed(`repository ${JSON.stringify(r)} is malformed`);
}

export function checkWindow(issuedAt: number, expiresAt: number, maxLifetime: number): void {
  checkUint('issuedAt', issuedAt);
  checkUint('expiresAt', expiresAt);
  if (expiresAt <= issuedAt || expiresAt - issuedAt > maxLifetime)
    throw malformed(`the lifetime is above 0 and at most ${maxLifetime} seconds`);
}

export function compareCodeUnits(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Sorted by code unit; refuses a repeated entry. */
export function sortedUnique(name: string, values: readonly string[]): string[] {
  const out = [...values].sort(compareCodeUnits);
  for (let i = 1; i < out.length; i++)
    if (out[i] === out[i - 1]) throw malformed(`${name} lists ${JSON.stringify(out[i])} twice`);
  return out;
}

/** Refuse a decoded list unless it is already sorted by code unit and unique. */
export function inWireOrder(name: string, values: readonly string[]): void {
  const sorted = sortedUnique(name, values);
  if (sorted.some((v, i) => v !== values[i]))
    throw malformed(`${name} is not sorted in the proof body`);
}

/** The irreversible class and every dotted sub-class of it (`irreversible.delete`). */
export function isIrreversibleClass(c: string): boolean {
  return c === IRREVERSIBLE_CLASS || c.startsWith(`${IRREVERSIBLE_CLASS}.`);
}

export function checkTime(issuedAt: number, expiresAt: number, now: number): void {
  if (now + CLOCK_SKEW_SECONDS < issuedAt)
    throw new MachineProofError('the proof is not valid yet', 'NOT_YET_VALID');
  if (now >= expiresAt) throw new MachineProofError('the proof has expired', 'EXPIRED');
}

// ---- envelope ----

export interface Envelope {
  body: Uint8Array;
  signature: Uint8Array;
}

function canonicalBase64(s: unknown): Uint8Array {
  if (typeof s !== 'string') throw malformed('envelope field is not a string');
  let bytes: Uint8Array;
  try {
    bytes = fromBase64(s);
  } catch {
    throw malformed('envelope field is not base64');
  }
  if (toBase64(bytes) !== s) throw malformed('envelope field is not canonical base64');
  return bytes;
}

export function readEnvelope(json: string): Envelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw malformed('the proof envelope is not JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    throw malformed('the proof envelope is not an object');
  const env = parsed as Record<string, unknown>;
  const keys = Object.keys(env).sort(compareCodeUnits);
  if (keys.join(',') !== 'body,signature,v' || env.v !== MACHINE_PROOF_VERSION)
    throw malformed('the proof envelope has the wrong fields or version');
  const body = canonicalBase64(env.body);
  const signature = canonicalBase64(env.signature);
  if (signature.byteLength !== 64) throw malformed('the signature is 64 bytes');
  return { body, signature };
}

export function writeEnvelope(body: Uint8Array, signature: Uint8Array): string {
  return JSON.stringify({
    v: MACHINE_PROOF_VERSION,
    body: toBase64(body),
    signature: toBase64(signature),
  });
}

export async function signBody(
  domain: string,
  body: Uint8Array,
  privateKey: CryptoKey,
  publicKey: Uint8Array
): Promise<string> {
  const signed = concat(encoder.encode(domain), body);
  const signature = await ed25519Sign(privateKey, signed);
  if (!(await ed25519Verify(publicKey, signature, signed)))
    throw malformed('the signing key does not match the public key it names');
  return writeEnvelope(body, signature);
}

export async function checkSignature(
  domain: string,
  env: Envelope,
  publicKey: Uint8Array
): Promise<void> {
  const ok = await ed25519Verify(
    publicKey,
    env.signature,
    concat(encoder.encode(domain), env.body)
  );
  if (!ok) throw new MachineProofError('the proof signature does not verify', 'BAD_SIGNATURE');
}

export function checkTrustedSigner(signerKey: Uint8Array, signerKeys: readonly Uint8Array[]): void {
  if (!signerKeys.some((k) => equalBytes(k, signerKey)))
    throw new MachineProofError(
      'the proof is signed by a key with no certificate under the trusted authority',
      'UNTRUSTED_SIGNER'
    );
}

/** Decode with `decode`, re-encode with `encode`, and refuse unless the bytes are identical. */
export function decodeCanonical<T>(
  body: Uint8Array,
  decode: (r: WireReader) => T,
  encode: (v: T) => Uint8Array
): T {
  let value: T;
  try {
    const r = new WireReader(body);
    value = decode(r);
    r.end();
  } catch (err) {
    if (err instanceof MachineProofError) throw err;
    if (err instanceof WireFormatError || err instanceof RangeError) throw malformed(err.message);
    throw err;
  }
  if (!equalBytes(encode(value), body)) throw malformed('the proof body is not in canonical form');
  return value;
}

export function readTag(r: WireReader, tag: string): void {
  if (r.string() !== tag) throw malformed(`the proof body is not a ${tag}`);
}

export function readUint64(r: WireReader): number {
  const v = r.uint64();
  if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw malformed('a time or counter is out of range');
  return Number(v);
}

export function readFixed(r: WireReader, len: number, name: string): Uint8Array {
  const v = new Uint8Array(r.bytes());
  checkFixed(name, v, len);
  return v;
}
