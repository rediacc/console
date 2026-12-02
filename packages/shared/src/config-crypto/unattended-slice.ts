/**
 * Unattended slices (PLAN-config-unlock-security Design E6): what a user approves for work that
 * runs while nobody watches (an unattended window, a routine, a permanent machine key), sealed to
 * the one key that runs it.
 *
 * A slice payload carries, per config, the leaf keys of the approved machines and repositories and
 * of the base leaves a machine command reads (leaf-keys.ts `SliceKeys`, cut by config-slices
 * `unattendedPointers`), the policy keys of the config's records, the version it was cut from, and
 * an expiry the user picked. It never carries the CEK or a content key, so its holder opens the
 * approved leaves and no other.
 *
 * SEALING. The payload is sealed to an X25519 public key: an executor's encryption key, which the
 * browser takes only from a statement the executor's identity key signed (executor-enc-key.ts), or a
 * machine key's own public key. The seal is the bound handoff blob (handoff.ts v2) with the binding
 *
 *   JSON ['rediacc-unattended-slice-v1', sliceId, orgId, kind, SHA-256(recipient SPKI) hex, expiresAt]
 *
 * so a sealed slice moved to another id, org, kind or recipient, or relabelled with a later expiry,
 * does not open, and the opened payload must repeat the same fields.
 *
 * APPROVAL. The account server stores the sealed slice and the clear facts it needs to list and
 * expire it (kind, recipient fingerprint, expiry, counts, the scope digest), never a key and never
 * a machine or repository name: those travel sealed, the names twice (once inside the payload for
 * the executor, once as a descriptor under a CEK-derived key for the settings list). A change to
 * the approved set is a new slice with a new id; the server has no update.
 */

import { aesDecryptFromString, aesEncryptToString, fromBase64 } from './aes.js';
import { canonicalize } from './canonical.js';
import { cekIkmKey } from './cek-companions.js';
import { isX25519Spki } from './executor-enc-derive.js';
import { cekHandoffDecrypt, cekHandoffEncrypt } from './handoff.js';
import { parseSliceKeys, type SliceKeys } from './leaf-keys.js';
import { parseRunSlice, type RunSlicePolicyKey } from './run-slice.js';
import type { CekHandoffBlob } from './types.js';

/** What a slice is approved for. */
export const UNATTENDED_SLICE_KINDS = ['window', 'routine', 'machine-key'] as const;
export type UnattendedSliceKind = (typeof UNATTENDED_SLICE_KINDS)[number];

/** The longest expiry a user may approve, counted from approval. */
export const UNATTENDED_SLICE_MAX_MS = 30 * 24 * 3_600_000;

/** The machines and repositories a slice is approved for, by config entry name. */
export interface UnattendedScope {
  machines: string[];
  repos: string[];
}

/** One config's part of a slice. */
export interface UnattendedConfigSlice {
  slice: SliceKeys;
  /** The config version the leaf keys were cut from. */
  baseVersion: number;
  /** The policy keys of the config's own record and of the org-level config's. */
  policy: RunSlicePolicyKey[];
}

/**
 * What a window's slice carries for its held-call question cards (PLAN-config-unlock-security
 * Design E4): the window's card key (scoped-keys.ts `deriveUnattendedCardKey`) and the org's subject
 * key bytes (findings `deriveSubjectKeyBytes`), both base64, never the CEK.
 */
export interface UnattendedCardKeys {
  windowId: string;
  cardKey: string;
  subjectKey: string;
}

export interface UnattendedSlicePayload {
  v: 1;
  sliceId: string;
  orgId: string;
  kind: UnattendedSliceKind;
  scope: UnattendedScope;
  configs: UnattendedConfigSlice[];
  /** Epoch milliseconds after which the slice is refused. */
  expiresAt: number;
  /** The user who approved it. */
  approvedBy: string;
  /** A window's question-card keys; absent for a routine or a machine key. */
  cards?: UnattendedCardKeys;
}

export type UnattendedSliceErrorCode =
  | 'UNATTENDED_SLICE_MALFORMED'
  | 'UNATTENDED_SLICE_EXPIRED'
  | 'UNATTENDED_SLICE_WRONG_BINDING';

/** A slice that does not parse, is past its expiry, or was sealed for another id, org, kind or key. */
export class UnattendedSliceError extends Error {
  constructor(
    message: string,
    readonly code: UnattendedSliceErrorCode
  ) {
    super(message);
    this.name = 'UnattendedSliceError';
  }
}

const SLICE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function buf(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function malformed(what: string): UnattendedSliceError {
  return new UnattendedSliceError(`An unattended slice ${what}.`, 'UNATTENDED_SLICE_MALFORMED');
}

/** SHA-256 hex of a recipient's SPKI: the fingerprint the binding and the server record carry. */
export async function recipientDigest(recipientSpki: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', buf(fromBase64(recipientSpki)))));
}

/** A scope with each list deduplicated and sorted, so equal sets compare and digest equal. */
export function normalizeScope(scope: UnattendedScope): UnattendedScope {
  const norm = (names: readonly string[]) => [...new Set(names)].sort(byCodeUnit);
  return { machines: norm(scope.machines), repos: norm(scope.repos) };
}

/** SHA-256 hex of the canonical scope: what the server records, so a changed set is a changed digest. */
export async function unattendedScopeDigest(scope: UnattendedScope): Promise<string> {
  const bytes = canonicalize({ v: 1, ...normalizeScope(scope) });
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', buf(bytes))));
}

/** The facts a sealed slice is bound to (see the header). */
export interface UnattendedSliceBinding {
  sliceId: string;
  orgId: string;
  kind: UnattendedSliceKind;
  recipientSpki: string;
  expiresAt: number;
}

async function bindingText(binding: UnattendedSliceBinding): Promise<string> {
  if (!SLICE_ID_RE.test(binding.sliceId)) throw malformed('id is not [A-Za-z0-9_-]{1,128}');
  if (!isX25519Spki(binding.recipientSpki)) throw malformed('recipient is not an X25519 key');
  return JSON.stringify([
    'rediacc-unattended-slice-v1',
    binding.sliceId,
    binding.orgId,
    binding.kind,
    await recipientDigest(binding.recipientSpki),
    binding.expiresAt,
  ]);
}

function importRecipient(spki: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('spki', buf(fromBase64(spki)), { name: 'X25519' }, false, []);
}

/** Seal a payload to its recipient; answers the sealed text the server stores. */
export async function sealUnattendedSlice(
  payload: UnattendedSlicePayload,
  recipientSpki: string
): Promise<string> {
  const binding = await bindingText({ ...payload, recipientSpki });
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  try {
    const blob = await cekHandoffEncrypt(plaintext, await importRecipient(recipientSpki), binding);
    return JSON.stringify(blob);
  } finally {
    plaintext.fill(0);
  }
}

function parseScope(raw: unknown): UnattendedScope {
  const names = (v: unknown) => Array.isArray(v) && v.every((n) => typeof n === 'string');
  if (!isPlainObject(raw) || !names(raw.machines) || !names(raw.repos)) {
    throw malformed('scope must list its machines and repositories');
  }
  return { machines: raw.machines as string[], repos: raw.repos as string[] };
}

function parseConfigSlice(raw: unknown): UnattendedConfigSlice {
  if (!isPlainObject(raw)) throw malformed('config entry must be an object');
  try {
    // A run slice with the slice's own expiry checks the same fields; the expiry is the payload's.
    const run = parseRunSlice({ v: 1, ...raw, expiresAt: 0 });
    return { slice: parseSliceKeys(run.slice), baseVersion: run.baseVersion, policy: run.policy };
  } catch (error) {
    throw malformed(`config entry is malformed: ${(error as Error).message}`);
  }
}

/** Parse a payload from JSON input; UNATTENDED_SLICE_MALFORMED names what is wrong. */
export function parseUnattendedSlicePayload(raw: unknown): UnattendedSlicePayload {
  if (!isPlainObject(raw) || raw.v !== 1) throw malformed('must be a v1 object');
  const { sliceId, orgId, kind, scope, configs, expiresAt, approvedBy, cards } = raw;
  if (typeof sliceId !== 'string' || typeof orgId !== 'string' || typeof approvedBy !== 'string') {
    throw malformed('must name its id, org and approver');
  }
  if (!UNATTENDED_SLICE_KINDS.includes(kind as UnattendedSliceKind)) {
    throw malformed('kind is not window, routine or machine-key');
  }
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) {
    throw malformed('must name its expiry');
  }
  if (!Array.isArray(configs) || configs.length === 0) throw malformed('must carry a config');
  return {
    v: 1,
    sliceId,
    orgId,
    kind: kind as UnattendedSliceKind,
    scope: parseScope(scope),
    configs: configs.map(parseConfigSlice),
    expiresAt,
    approvedBy,
    ...(cards === undefined ? {} : { cards: parseCards(cards) }),
  };
}

function isKeyText(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    return fromBase64(value).byteLength === 32;
  } catch {
    return false;
  }
}

function parseCards(raw: unknown): UnattendedCardKeys {
  const ok =
    isPlainObject(raw) &&
    typeof raw.windowId === 'string' &&
    raw.windowId !== '' &&
    isKeyText(raw.cardKey) &&
    isKeyText(raw.subjectKey);
  if (!ok) throw malformed('cards must name the window and carry two 32-byte keys');
  const { windowId, cardKey, subjectKey } = raw as unknown as UnattendedCardKeys;
  return { windowId, cardKey, subjectKey };
}

/** Refuse a payload past its expiry. */
export function assertUnattendedSliceLive(payload: UnattendedSlicePayload, now: number): void {
  if (now > payload.expiresAt) {
    throw new UnattendedSliceError(
      'The approved unattended slice has expired; a user approves a new one.',
      'UNATTENDED_SLICE_EXPIRED'
    );
  }
}

/** What the opener knows on its own, never from the sealed text. */
export interface ExpectedUnattendedSlice {
  sliceId: string;
  orgId: string;
  kind: UnattendedSliceKind;
  /** The opener's own public key (base64 SPKI). */
  recipientSpki: string;
  /** The expiry the server lists; the sealed binding must name the same. */
  expiresAt: number;
  now: number;
}

/**
 * Open a sealed slice with the recipient's private key, then check that the payload repeats the
 * binding and is unexpired. Throws UnattendedSliceError.
 */
export async function openUnattendedSlice(
  sealed: string,
  recipientPrivateKey: CryptoKey,
  expected: ExpectedUnattendedSlice
): Promise<UnattendedSlicePayload> {
  let blob: CekHandoffBlob;
  try {
    blob = JSON.parse(sealed) as CekHandoffBlob;
  } catch {
    throw malformed('is not a sealed blob');
  }
  let plaintext: Uint8Array;
  try {
    plaintext = await cekHandoffDecrypt(blob, recipientPrivateKey, await bindingText(expected));
  } catch (error) {
    if (error instanceof UnattendedSliceError) throw error;
    throw new UnattendedSliceError(
      'The unattended slice was not sealed for this id, org, kind, expiry and key.',
      'UNATTENDED_SLICE_WRONG_BINDING'
    );
  }
  let payload: UnattendedSlicePayload;
  try {
    payload = parseUnattendedSlicePayload(JSON.parse(new TextDecoder().decode(plaintext)));
  } finally {
    plaintext.fill(0);
  }
  const same =
    payload.sliceId === expected.sliceId &&
    payload.orgId === expected.orgId &&
    payload.kind === expected.kind &&
    payload.expiresAt === expected.expiresAt;
  if (!same) {
    throw new UnattendedSliceError(
      'The unattended slice payload names another id, org, kind or expiry than its seal.',
      'UNATTENDED_SLICE_WRONG_BINDING'
    );
  }
  assertUnattendedSliceLive(payload, expected.now);
  return payload;
}

// ── The descriptor: the approved names, for the settings list ──────────────────────────────────

const DESCRIPTOR_INFO = new TextEncoder().encode('rediacc-unattended-descriptor-v1');

async function descriptorKey(cek: CryptoKey, orgId: string): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: buf(new TextEncoder().encode(orgId)),
      info: buf(DESCRIPTOR_INFO),
    },
    await cekIkmKey(cek),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function descriptorAad(ref: { sliceId: string; orgId: string }): Uint8Array {
  return new TextEncoder().encode(
    JSON.stringify(['rediacc-unattended-descriptor-v1', ref.sliceId, ref.orgId])
  );
}

/** Seal the approved names under a key derived from the CEK, bound to the slice id and org. */
export async function sealSliceDescriptor(
  cek: CryptoKey,
  ref: { sliceId: string; orgId: string },
  scope: UnattendedScope
): Promise<string> {
  const plaintext = new TextEncoder().encode(JSON.stringify(normalizeScope(scope)));
  return aesEncryptToString(await descriptorKey(cek, ref.orgId), plaintext, descriptorAad(ref));
}

/** Open a descriptor sealed by {@link sealSliceDescriptor}. Throws on any key, id or org mismatch. */
export async function openSliceDescriptor(
  cek: CryptoKey,
  ref: { sliceId: string; orgId: string },
  sealed: string
): Promise<UnattendedScope> {
  const plaintext = await aesDecryptFromString(
    await descriptorKey(cek, ref.orgId),
    sealed,
    descriptorAad(ref)
  );
  return parseScope(JSON.parse(new TextDecoder().decode(plaintext)));
}
