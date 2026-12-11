/**
 * Per-command machine proofs (PLAN-machine-access-approvals MA1, rulings R2 and R3): the formats
 * renet's one verifier checks after SSH lets a connection in. Ed25519 through Web Crypto only, so
 * the browser, the CLI, Workers and Node sign and verify the same bytes; the Go twin is MA2's.
 *
 * Three formats:
 * - **Turn token**: the member's device key signs one command for one machine: the command digest,
 *   the machine's host key fingerprint, the session's console pass key (the holder), a lifetime of
 *   at most 2 minutes and a 16-byte nonce the machine burns.
 * - **Standing allowance**: a member's or admin's device key signs, once, the machines (host key
 *   fingerprints), repositories and command classes a holder key may use, an expiry and a cap per
 *   machine. The irreversible class is never allowed.
 * - **Holder signature**: the allowance's holder key signs each command: the allowance digest, one
 *   machine, the command digest, its class and repository, and a counter that only grows. The
 *   counter, the nonce and the cap are state, kept per machine by the caller (renet's proof store).
 *
 * Every proof binds the org and the authority generation (the `ssh_authorities` generation the
 * signer's certificate chains to), so a proof signed under a rotated-away authority fails.
 *
 * Canonical encoding: the body is SSH wire encoding (RFC 4251: uint32, uint64, length-prefixed
 * strings) in a fixed field order, lists sorted by code unit and unique. A verifier decodes the
 * body, re-encodes it and refuses any body whose bytes differ, so one proof has exactly one byte
 * form. The signature is Ed25519 over `<domain> || body`, with a domain string per format, so a
 * signature for one format never verifies as another.
 *
 * Envelope (JSON): `{ "v": 1, "body": base64(body), "signature": base64(64-byte signature) }`,
 * canonical base64 only. The signer's raw public key is inside the body; the caller passes the keys
 * it has already chained to the trusted authority through their certificates (`signerKeys`).
 *
 * Body field order (`string` = uint32 length + bytes, `bytes` likewise, `list` = a `bytes` field
 * holding packed `string`s):
 * - turn:      string "rediacc-turn-v1", string orgId, uint64 authorityGeneration, bytes signerKey(32),
 *              string hostKeyFingerprint, bytes commandDigest(32), bytes holderKey(32),
 *              uint64 issuedAt, uint64 expiresAt, bytes nonce(16)
 * - allowance: string "rediacc-allowance-v1", string orgId, uint64 authorityGeneration,
 *              bytes signerKey(32), bytes allowanceId(16), list hostKeyFingerprints,
 *              list repositories, list classes, bytes holderKey(32), uint64 issuedAt,
 *              uint64 expiresAt, uint32 capPerMachine
 * - holder:    string "rediacc-holder-v1", bytes allowanceDigest(32), string hostKeyFingerprint,
 *              bytes commandDigest(32), string commandClass, string repository ("" for none),
 *              uint64 counter, uint64 issuedAt, uint64 expiresAt
 * `allowanceDigest` is SHA-256 over the allowance's signed bytes (`<allowance domain> || body`).
 * Times are Unix seconds.
 */

import { fromBase64, toBase64 } from '../config-crypto/aes.js';
import { ed25519Sign, ed25519Verify } from '../ssh-ca/keys.js';
import {
  packStrings,
  unpackStrings,
  WireFormatError,
  WireReader,
  WireWriter,
} from '../ssh-ca/wire.js';

export const MACHINE_PROOF_VERSION = 1;

export const TURN_TOKEN_DOMAIN = 'rediacc-machine-proof-turn-v1\n';
export const ALLOWANCE_DOMAIN = 'rediacc-machine-proof-allowance-v1\n';
export const HOLDER_SIGNATURE_DOMAIN = 'rediacc-machine-proof-holder-v1\n';
export const COMMAND_DIGEST_DOMAIN = 'rediacc-command-v1\n';

const TURN_TAG = 'rediacc-turn-v1';
const ALLOWANCE_TAG = 'rediacc-allowance-v1';
const HOLDER_TAG = 'rediacc-holder-v1';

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

const NONCE_BYTES = 16;
const ALLOWANCE_ID_BYTES = 16;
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

const encoder = new TextEncoder();

function ab(data: Uint8Array): ArrayBuffer {
  return data.slice().buffer as ArrayBuffer;
}

async function sha256(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', ab(data)));
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.byteLength + b.byteLength);
  out.set(a, 0);
  out.set(b, a.byteLength);
  return out;
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function malformed(message: string): MachineProofError {
  return new MachineProofError(message, 'MALFORMED');
}

function randomBytes(n: number): Uint8Array {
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

function checkOrg(orgId: string): void {
  if (typeof orgId !== 'string' || orgId.length === 0 || orgId.length > 255)
    throw malformed('orgId is 1 to 255 characters');
}

function checkUint(name: string, v: number, max = Number.MAX_SAFE_INTEGER): void {
  if (!Number.isSafeInteger(v) || v < 0 || v > max) throw malformed(`${name} is out of range`);
}

function checkFixed(name: string, v: Uint8Array, len: number): void {
  if (!(v instanceof Uint8Array) || v.byteLength !== len)
    throw malformed(`${name} is ${len} bytes`);
}

function checkFingerprint(fp: string): void {
  if (typeof fp !== 'string' || !FINGERPRINT_RE.test(fp))
    throw malformed('a host key fingerprint is SHA256:<43 base64 characters>');
}

function checkClass(c: string): void {
  if (typeof c !== 'string' || !CLASS_RE.test(c))
    throw malformed(`command class ${JSON.stringify(c)} is malformed`);
}

function checkRepository(r: string): void {
  if (typeof r !== 'string' || !REPOSITORY_RE.test(r))
    throw malformed(`repository ${JSON.stringify(r)} is malformed`);
}

function checkWindow(issuedAt: number, expiresAt: number, maxLifetime: number): void {
  checkUint('issuedAt', issuedAt);
  checkUint('expiresAt', expiresAt);
  if (expiresAt <= issuedAt || expiresAt - issuedAt > maxLifetime)
    throw malformed(`the lifetime is above 0 and at most ${maxLifetime} seconds`);
}

function compareCodeUnits(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Sorted by code unit; refuses a repeated entry. */
function sortedUnique(name: string, values: readonly string[]): string[] {
  const out = [...values].sort(compareCodeUnits);
  for (let i = 1; i < out.length; i++)
    if (out[i] === out[i - 1]) throw malformed(`${name} lists ${JSON.stringify(out[i])} twice`);
  return out;
}

/** Refuse a decoded list unless it is already sorted by code unit and unique. */
function inWireOrder(name: string, values: readonly string[]): void {
  const sorted = sortedUnique(name, values);
  if (sorted.some((v, i) => v !== values[i]))
    throw malformed(`${name} is not sorted in the proof body`);
}

/** The irreversible class and every dotted sub-class of it (`irreversible.delete`). */
export function isIrreversibleClass(c: string): boolean {
  return c === IRREVERSIBLE_CLASS || c.startsWith(`${IRREVERSIBLE_CLASS}.`);
}

function checkTime(issuedAt: number, expiresAt: number, now: number): void {
  if (now + CLOCK_SKEW_SECONDS < issuedAt)
    throw new MachineProofError('the proof is not valid yet', 'NOT_YET_VALID');
  if (now >= expiresAt) throw new MachineProofError('the proof has expired', 'EXPIRED');
}

// ---- envelope ----

interface Envelope {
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

function readEnvelope(json: string): Envelope {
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

function writeEnvelope(body: Uint8Array, signature: Uint8Array): string {
  return JSON.stringify({
    v: MACHINE_PROOF_VERSION,
    body: toBase64(body),
    signature: toBase64(signature),
  });
}

async function signBody(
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

async function checkSignature(domain: string, env: Envelope, publicKey: Uint8Array): Promise<void> {
  const ok = await ed25519Verify(
    publicKey,
    env.signature,
    concat(encoder.encode(domain), env.body)
  );
  if (!ok) throw new MachineProofError('the proof signature does not verify', 'BAD_SIGNATURE');
}

function checkTrustedSigner(signerKey: Uint8Array, signerKeys: readonly Uint8Array[]): void {
  if (!signerKeys.some((k) => equalBytes(k, signerKey)))
    throw new MachineProofError(
      'the proof is signed by a key with no certificate under the trusted authority',
      'UNTRUSTED_SIGNER'
    );
}

/** Decode with `decode`, re-encode with `encode`, and refuse unless the bytes are identical. */
function decodeCanonical<T>(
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

function readTag(r: WireReader, tag: string): void {
  if (r.string() !== tag) throw malformed(`the proof body is not a ${tag}`);
}

function readUint64(r: WireReader): number {
  const v = r.uint64();
  if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw malformed('a time or counter is out of range');
  return Number(v);
}

function readFixed(r: WireReader, len: number, name: string): Uint8Array {
  const v = new Uint8Array(r.bytes());
  checkFixed(name, v, len);
  return v;
}

// ---- turn token ----

/** The decoded body of a turn token. */
export interface TurnToken {
  orgId: string;
  authorityGeneration: number;
  signerKey: Uint8Array;
  hostKeyFingerprint: string;
  commandDigest: Uint8Array;
  holderKey: Uint8Array;
  issuedAt: number;
  expiresAt: number;
  nonce: Uint8Array;
}

function encodeTurn(t: TurnToken): Uint8Array {
  return new WireWriter()
    .string(TURN_TAG)
    .string(t.orgId)
    .uint64(BigInt(t.authorityGeneration))
    .bytes(t.signerKey)
    .string(t.hostKeyFingerprint)
    .bytes(t.commandDigest)
    .bytes(t.holderKey)
    .uint64(BigInt(t.issuedAt))
    .uint64(BigInt(t.expiresAt))
    .bytes(t.nonce)
    .finish();
}

function checkTurn(t: TurnToken): void {
  checkOrg(t.orgId);
  checkUint('authorityGeneration', t.authorityGeneration);
  checkFixed('signerKey', t.signerKey, 32);
  checkFingerprint(t.hostKeyFingerprint);
  checkFixed('commandDigest', t.commandDigest, 32);
  checkFixed('holderKey', t.holderKey, 32);
  checkWindow(t.issuedAt, t.expiresAt, TURN_TOKEN_MAX_LIFETIME_SECONDS);
  checkFixed('nonce', t.nonce, NONCE_BYTES);
}

function decodeTurn(r: WireReader): TurnToken {
  readTag(r, TURN_TAG);
  const t: TurnToken = {
    orgId: r.string(),
    authorityGeneration: readUint64(r),
    signerKey: readFixed(r, 32, 'signerKey'),
    hostKeyFingerprint: r.string(),
    commandDigest: readFixed(r, 32, 'commandDigest'),
    holderKey: readFixed(r, 32, 'holderKey'),
    issuedAt: readUint64(r),
    expiresAt: readUint64(r),
    nonce: readFixed(r, NONCE_BYTES, 'nonce'),
  };
  checkTurn(t);
  return t;
}

export interface SignTurnTokenInput {
  orgId: string;
  authorityGeneration: number;
  hostKeyFingerprint: string;
  commandDigest: Uint8Array;
  /** The raw public key of the session's console pass, the key the SSH connection presents. */
  holderKey: Uint8Array;
  issuedAt?: number;
  /** Defaults to `issuedAt` + 2 minutes; never later. */
  expiresAt?: number;
  /** Drawn at random unless given (fixed only for test vectors). */
  nonce?: Uint8Array;
  signerPrivateKey: CryptoKey;
  signerPublicKey: Uint8Array;
}

/** Sign a turn token; returns the envelope as JSON text. */
export async function signTurnToken(input: SignTurnTokenInput): Promise<string> {
  const issuedAt = input.issuedAt ?? Math.floor(Date.now() / 1000);
  const t: TurnToken = {
    orgId: input.orgId,
    authorityGeneration: input.authorityGeneration,
    signerKey: input.signerPublicKey,
    hostKeyFingerprint: input.hostKeyFingerprint,
    commandDigest: input.commandDigest,
    holderKey: input.holderKey,
    issuedAt,
    expiresAt: input.expiresAt ?? issuedAt + TURN_TOKEN_MAX_LIFETIME_SECONDS,
    nonce: input.nonce ?? randomBytes(NONCE_BYTES),
  };
  checkTurn(t);
  return await signBody(
    TURN_TOKEN_DOMAIN,
    encodeTurn(t),
    input.signerPrivateKey,
    input.signerPublicKey
  );
}

/** What the machine knows when a command arrives with a turn token. */
export interface TurnTokenContext {
  orgId: string;
  authorityGeneration: number;
  /** This machine's own host key fingerprint, read from its host key, never from the request. */
  hostKeyFingerprint: string;
  /** The digest of the command actually about to run. */
  commandDigest: Uint8Array;
  /** The public key the SSH connection authenticated with (the console pass key). */
  holderKey: Uint8Array;
  /** Device keys whose certificates the caller has verified under the trusted authority. */
  signerKeys: readonly Uint8Array[];
  /** Unix seconds. */
  now: number;
}

/**
 * Verify a turn token for one command on this machine. Returns the decoded token; the caller burns
 * `nonce` in its store and refuses a nonce already burned.
 */
export async function verifyTurnToken(
  envelopeJson: string,
  ctx: TurnTokenContext
): Promise<TurnToken> {
  const env = readEnvelope(envelopeJson);
  const t = decodeCanonical(env.body, decodeTurn, encodeTurn);
  checkTrustedSigner(t.signerKey, ctx.signerKeys);
  await checkSignature(TURN_TOKEN_DOMAIN, env, t.signerKey);
  if (t.orgId !== ctx.orgId)
    throw new MachineProofError('the proof names another org', 'WRONG_ORG');
  if (t.authorityGeneration !== ctx.authorityGeneration)
    throw new MachineProofError('the proof names another authority generation', 'WRONG_GENERATION');
  if (t.hostKeyFingerprint !== ctx.hostKeyFingerprint)
    throw new MachineProofError('the proof names another machine', 'WRONG_MACHINE');
  if (!equalBytes(t.commandDigest, ctx.commandDigest))
    throw new MachineProofError('the proof names another command', 'WRONG_COMMAND');
  if (!equalBytes(t.holderKey, ctx.holderKey))
    throw new MachineProofError('the proof names another holder key', 'WRONG_HOLDER');
  checkTime(t.issuedAt, t.expiresAt, ctx.now);
  return t;
}

// ---- standing allowance ----

/** The decoded body of a standing allowance. */
export interface Allowance {
  orgId: string;
  authorityGeneration: number;
  signerKey: Uint8Array;
  allowanceId: Uint8Array;
  hostKeyFingerprints: string[];
  repositories: string[];
  classes: string[];
  holderKey: Uint8Array;
  issuedAt: number;
  expiresAt: number;
  capPerMachine: number;
}

function encodeAllowance(a: Allowance): Uint8Array {
  return new WireWriter()
    .string(ALLOWANCE_TAG)
    .string(a.orgId)
    .uint64(BigInt(a.authorityGeneration))
    .bytes(a.signerKey)
    .bytes(a.allowanceId)
    .bytes(packStrings(a.hostKeyFingerprints))
    .bytes(packStrings(a.repositories))
    .bytes(packStrings(a.classes))
    .bytes(a.holderKey)
    .uint64(BigInt(a.issuedAt))
    .uint64(BigInt(a.expiresAt))
    .uint32(a.capPerMachine)
    .finish();
}

function checkAllowance(a: Allowance): void {
  checkOrg(a.orgId);
  checkUint('authorityGeneration', a.authorityGeneration);
  checkFixed('signerKey', a.signerKey, 32);
  checkFixed('allowanceId', a.allowanceId, ALLOWANCE_ID_BYTES);
  if (a.hostKeyFingerprints.length === 0)
    throw malformed('an allowance names at least one machine');
  a.hostKeyFingerprints.forEach(checkFingerprint);
  a.repositories.forEach(checkRepository);
  if (a.classes.length === 0) throw malformed('an allowance names at least one command class');
  a.classes.forEach(checkClass);
  if (a.classes.some(isIrreversibleClass))
    throw malformed('no allowance covers an irreversible command');
  checkFixed('holderKey', a.holderKey, 32);
  checkWindow(a.issuedAt, a.expiresAt, ALLOWANCE_MAX_LIFETIME_SECONDS);
  checkUint('capPerMachine', a.capPerMachine, 0xffff_ffff);
  if (a.capPerMachine === 0) throw malformed('an allowance cap is at least 1');
}

function decodeAllowance(r: WireReader): Allowance {
  readTag(r, ALLOWANCE_TAG);
  const a: Allowance = {
    orgId: r.string(),
    authorityGeneration: readUint64(r),
    signerKey: readFixed(r, 32, 'signerKey'),
    allowanceId: readFixed(r, ALLOWANCE_ID_BYTES, 'allowanceId'),
    hostKeyFingerprints: unpackStrings(r.bytes()),
    repositories: unpackStrings(r.bytes()),
    classes: unpackStrings(r.bytes()),
    holderKey: readFixed(r, 32, 'holderKey'),
    issuedAt: readUint64(r),
    expiresAt: readUint64(r),
    capPerMachine: r.uint32(),
  };
  checkAllowance(a);
  // Sorted and unique on the wire. The canonical re-encode writes the lists in the order they were
  // read, so it cannot catch an out-of-order list; this comparison does.
  inWireOrder('hostKeyFingerprints', a.hostKeyFingerprints);
  inWireOrder('repositories', a.repositories);
  inWireOrder('classes', a.classes);
  return a;
}

export interface SignAllowanceInput {
  orgId: string;
  authorityGeneration: number;
  /** Drawn at random unless given; the id the signed notice revokes. */
  allowanceId?: Uint8Array;
  hostKeyFingerprints: readonly string[];
  /** Repositories a command may name; a command naming none (machine level) is always in scope. */
  repositories: readonly string[];
  classes: readonly string[];
  holderKey: Uint8Array;
  issuedAt?: number;
  expiresAt: number;
  capPerMachine: number;
  signerPrivateKey: CryptoKey;
  signerPublicKey: Uint8Array;
}

/** Sign a standing allowance; returns the envelope as JSON text. */
export async function signAllowance(input: SignAllowanceInput): Promise<string> {
  const a: Allowance = {
    orgId: input.orgId,
    authorityGeneration: input.authorityGeneration,
    signerKey: input.signerPublicKey,
    allowanceId: input.allowanceId ?? randomBytes(ALLOWANCE_ID_BYTES),
    hostKeyFingerprints: sortedUnique('hostKeyFingerprints', input.hostKeyFingerprints),
    repositories: sortedUnique('repositories', input.repositories),
    classes: sortedUnique('classes', input.classes),
    holderKey: input.holderKey,
    issuedAt: input.issuedAt ?? Math.floor(Date.now() / 1000),
    expiresAt: input.expiresAt,
    capPerMachine: input.capPerMachine,
  };
  checkAllowance(a);
  return await signBody(
    ALLOWANCE_DOMAIN,
    encodeAllowance(a),
    input.signerPrivateKey,
    input.signerPublicKey
  );
}

/** SHA-256 over an allowance's signed bytes, the value a holder signature binds to. */
async function allowanceDigest(body: Uint8Array): Promise<Uint8Array> {
  return await sha256(concat(encoder.encode(ALLOWANCE_DOMAIN), body));
}

// ---- holder signature ----

/** The decoded body of a holder's per-command signature. */
export interface HolderSignature {
  allowanceDigest: Uint8Array;
  hostKeyFingerprint: string;
  commandDigest: Uint8Array;
  commandClass: string;
  /** `null` for a machine-level command. */
  repository: string | null;
  counter: number;
  issuedAt: number;
  expiresAt: number;
}

function encodeHolder(h: HolderSignature): Uint8Array {
  return new WireWriter()
    .string(HOLDER_TAG)
    .bytes(h.allowanceDigest)
    .string(h.hostKeyFingerprint)
    .bytes(h.commandDigest)
    .string(h.commandClass)
    .string(h.repository ?? '')
    .uint64(BigInt(h.counter))
    .uint64(BigInt(h.issuedAt))
    .uint64(BigInt(h.expiresAt))
    .finish();
}

function checkHolder(h: HolderSignature): void {
  checkFixed('allowanceDigest', h.allowanceDigest, 32);
  checkFingerprint(h.hostKeyFingerprint);
  checkFixed('commandDigest', h.commandDigest, 32);
  checkClass(h.commandClass);
  if (h.repository !== null) checkRepository(h.repository);
  checkUint('counter', h.counter);
  if (h.counter === 0) throw malformed('a holder counter starts at 1');
  checkWindow(h.issuedAt, h.expiresAt, HOLDER_SIGNATURE_MAX_LIFETIME_SECONDS);
}

function decodeHolder(r: WireReader): HolderSignature {
  readTag(r, HOLDER_TAG);
  const allowanceDigestBytes = readFixed(r, 32, 'allowanceDigest');
  const hostKeyFingerprint = r.string();
  const commandDigestBytes = readFixed(r, 32, 'commandDigest');
  const commandClass = r.string();
  const repo = r.string();
  const h: HolderSignature = {
    allowanceDigest: allowanceDigestBytes,
    hostKeyFingerprint,
    commandDigest: commandDigestBytes,
    commandClass,
    repository: repo === '' ? null : repo,
    counter: readUint64(r),
    issuedAt: readUint64(r),
    expiresAt: readUint64(r),
  };
  checkHolder(h);
  return h;
}

export interface SignHolderSignatureInput {
  /** The allowance envelope this holder was given. */
  allowance: string;
  hostKeyFingerprint: string;
  commandDigest: Uint8Array;
  commandClass: string;
  repository: string | null;
  /** Strictly above the last counter this holder used on this machine; starts at 1. */
  counter: number;
  issuedAt?: number;
  /** Defaults to `issuedAt` + 2 minutes; never later. */
  expiresAt?: number;
  holderPrivateKey: CryptoKey;
}

/** Sign one command under an allowance with its holder key; returns the envelope as JSON text. */
export async function signHolderSignature(input: SignHolderSignatureInput): Promise<string> {
  const allowanceEnv = readEnvelope(input.allowance);
  decodeCanonical(allowanceEnv.body, decodeAllowance, encodeAllowance);
  const issuedAt = input.issuedAt ?? Math.floor(Date.now() / 1000);
  const h: HolderSignature = {
    allowanceDigest: await allowanceDigest(allowanceEnv.body),
    hostKeyFingerprint: input.hostKeyFingerprint,
    commandDigest: input.commandDigest,
    commandClass: input.commandClass,
    repository: input.repository,
    counter: input.counter,
    issuedAt,
    expiresAt: input.expiresAt ?? issuedAt + HOLDER_SIGNATURE_MAX_LIFETIME_SECONDS,
  };
  checkHolder(h);
  const body = encodeHolder(h);
  const signature = await ed25519Sign(
    input.holderPrivateKey,
    concat(encoder.encode(HOLDER_SIGNATURE_DOMAIN), body)
  );
  // No self-check against the allowance's holder key: a mismatched key is the verifier's to refuse.
  return writeEnvelope(body, signature);
}

/** What the machine knows when a command arrives under an allowance. */
export interface AllowanceContext {
  orgId: string;
  authorityGeneration: number;
  /** This machine's own host key fingerprint, read from its host key, never from the request. */
  hostKeyFingerprint: string;
  /** The digest of the command actually about to run. */
  commandDigest: Uint8Array;
  /** The class of the command about to run, as the machine classifies it. */
  commandClass: string;
  /** The repository the command acts on, or `null` for a machine-level command. */
  repository: string | null;
  /** Device keys whose certificates the caller has verified under the trusted authority. */
  signerKeys: readonly Uint8Array[];
  /** Unix seconds. */
  now: number;
}

export interface AllowanceUse {
  allowance: Allowance;
  allowanceId: Uint8Array;
  use: HolderSignature;
  /** The caller refuses unless this is above the last counter stored for (allowanceId, machine). */
  counter: number;
  /** The caller refuses once this many uses are stored for (allowanceId, machine). */
  capPerMachine: number;
}

/**
 * Verify one command run under a standing allowance with its holder signature, on this machine.
 * The caller then checks the allowance id against the notice's revocations, the counter against the
 * last one stored and the use count against the cap, all per machine.
 */
export async function verifyAllowanceUse(
  allowanceJson: string,
  holderJson: string,
  ctx: AllowanceContext
): Promise<AllowanceUse> {
  const aEnv = readEnvelope(allowanceJson);
  const a = decodeCanonical(aEnv.body, decodeAllowance, encodeAllowance);
  checkTrustedSigner(a.signerKey, ctx.signerKeys);
  await checkSignature(ALLOWANCE_DOMAIN, aEnv, a.signerKey);

  const hEnv = readEnvelope(holderJson);
  const h = decodeCanonical(hEnv.body, decodeHolder, encodeHolder);
  if (!equalBytes(h.allowanceDigest, await allowanceDigest(aEnv.body)))
    throw new MachineProofError('the holder signature names another allowance', 'WRONG_ALLOWANCE');
  await checkSignature(HOLDER_SIGNATURE_DOMAIN, hEnv, a.holderKey);

  if (a.orgId !== ctx.orgId)
    throw new MachineProofError('the allowance names another org', 'WRONG_ORG');
  if (a.authorityGeneration !== ctx.authorityGeneration)
    throw new MachineProofError(
      'the allowance names another authority generation',
      'WRONG_GENERATION'
    );
  if (
    !a.hostKeyFingerprints.includes(ctx.hostKeyFingerprint) ||
    h.hostKeyFingerprint !== ctx.hostKeyFingerprint
  )
    throw new MachineProofError('the proof names another machine', 'WRONG_MACHINE');
  if (
    !equalBytes(h.commandDigest, ctx.commandDigest) ||
    h.commandClass !== ctx.commandClass ||
    h.repository !== ctx.repository
  )
    throw new MachineProofError('the holder signature names another command', 'WRONG_COMMAND');
  if (!a.classes.includes(h.commandClass))
    throw new MachineProofError(
      `the allowance does not cover class ${h.commandClass}`,
      'CLASS_NOT_ALLOWED'
    );
  if (h.repository !== null && !a.repositories.includes(h.repository))
    throw new MachineProofError(
      `the allowance does not cover repository ${h.repository}`,
      'REPOSITORY_NOT_ALLOWED'
    );
  checkTime(a.issuedAt, a.expiresAt, ctx.now);
  checkTime(h.issuedAt, h.expiresAt, ctx.now);
  return {
    allowance: a,
    allowanceId: a.allowanceId,
    use: h,
    counter: h.counter,
    capPerMachine: a.capPerMachine,
  };
}
