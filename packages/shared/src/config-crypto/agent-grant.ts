/**
 * Agent grants: a bearer secret that hands an MCP agent the leaf keys of the machines and
 * repositories its grant covers (PLAN-rmcp-agent-grants.md Design 1; PLAN-config-unlock-security
 * Design E7).
 *
 * The browser draws `S` (32 random bytes) and shows it once as the bearer `rmcp_<grantId>.<base64url(S)>`.
 *
 *   authTag  = HMAC-SHA256(S, "rediacc-agent-grant-auth-v1")          the account server stores SHA-256(authTag) only
 *   K        = HKDF-SHA256(S, salt = grantId, info = "rediacc-agent-grant-wrap-v1")
 *   slot key = HKDF-SHA256(K, salt = grantId,
 *                info = "rediacc-agent-grant-slice-v2|" grantId "|" storeId "|" cekGeneration "|" configId)
 *
 * What the slot key wraps is the grant's SLICE: the leaf keys of the leaves its scope covers
 * (config-slices `scopedPointers`, leaf-keys.ts `SliceKeys`) and the policy keys of the grant's own
 * config and of the org-level config (run-slice.ts `RunSlicePolicyKey`), and the grant's intent key
 * (agent-intents.ts). Never the CEK and never the config's content key, so the bearer opens those
 * leaves and no sibling, and a grant holds no key that could seal a push: its config changes leave
 * as write intents sealed under the intent key, for a person to approve.
 *
 * The slice is the grant's whole exposure, so the bearer alone unwraps it; the account server
 * holds the wrap and the tag hash, never `S`, and no server secret takes part. The AAD pins the wrap
 * to its grant, store, config, team, content-key version and CEK generation, so a wrap moved to
 * another grant or config, relabelled, or carried past a CEK rotation does not open, and the opened
 * slice must name the same config and content-key version.
 *
 * The account server imports only `parseAgentBearer` and `hashAuthTag`; it never calls the wrap or the unwrap.
 */

import { isPasskeyVerifyKey, type PasskeyVerifyKey } from '../approval/passkey-signature.js';
import { aesDecryptFromString, aesEncryptToString, randomBytes, toBase64 } from './aes.js';
import { parseAgentIntentKey } from './agent-intents.js';
import { canonicalize } from './canonical.js';
import { ConfigIntegrityError } from './errors.js';
import { parseSliceKeys, type SliceKeys } from './leaf-keys.js';
import { parseRunSlice, type RunSlicePolicyKey, type RunSliceStepKey } from './run-slice.js';

/** Length in bytes of the agent secret `S`, of `authTag`, of `K` and of the slot key. */
export const AGENT_GRANT_SECRET_BYTES = 32;

/** Prefix of the bearer form. */
export const AGENT_BEARER_PREFIX = 'rmcp_';

/** Domain-separation strings of the derivations and of the wrap AAD. */
export const AGENT_GRANT_INFO = {
  AUTH: 'rediacc-agent-grant-auth-v1',
  WRAP: 'rediacc-agent-grant-wrap-v1',
  SLOT: 'rediacc-agent-grant-slice-v2',
  WRAP_AAD: 'rediacc-agent-grant-slice-key-v2',
} as const;

/** A grant id: the region prefix and the id, letters, digits, `_` and `-` only (no `.`, which ends it in the bearer). */
const GRANT_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

/** Extract ArrayBuffer from Uint8Array for Web Crypto API compatibility. */
function buf(data: Uint8Array): ArrayBuffer {
  if (data.byteOffset === 0 && data.byteLength === data.buffer.byteLength) {
    return data.buffer as ArrayBuffer;
  }
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.byteLength + b.byteLength);
  out.set(a, 0);
  out.set(b, a.byteLength);
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Strict base64url (no padding) decode; null when the text is not canonical base64url. */
function fromBase64Url(text: string): Uint8Array | null {
  if (!BASE64URL_RE.test(text) || text.length % 4 === 1) return null;
  const b64 = text.replaceAll('-', '+').replaceAll('_', '/');
  const bytes = Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) =>
    c.charCodeAt(0)
  );
  // Non-canonical trailing bits decode to the same bytes as another text; refuse them.
  return toBase64Url(bytes) === text ? bytes : null;
}

function assertSecret(name: string, value: Uint8Array): void {
  if (!(value instanceof Uint8Array) || value.byteLength !== AGENT_GRANT_SECRET_BYTES) {
    throw new Error(`${name} must be ${AGENT_GRANT_SECRET_BYTES} bytes`);
  }
}

function assertGrantId(grantId: string): void {
  if (typeof grantId !== 'string' || !GRANT_ID_RE.test(grantId)) {
    throw new Error('grantId must be 1-128 characters of [A-Za-z0-9_-]');
  }
}

function assertInteger(name: string, value: number, min: number): void {
  if (!Number.isInteger(value) || value < min) {
    throw new Error(`${name} must be an integer >= ${min} (got ${value})`);
  }
}

/**
 * HKDF-SHA256 (RFC 5869) over byte strings, `length` bytes of output. The derivations below go through
 * this one helper, which the tests pin to RFC 5869 test case 1.
 */
export async function agentGrantHkdf(
  ikm: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
  length: number
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', buf(ikm), 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: buf(salt), info: buf(info) },
    key,
    length * 8
  );
  return new Uint8Array(bits);
}

/** What a grant's wrapped slice is bound to. */
export interface AgentGrantBinding {
  grantId: string;
  storeId: string;
  configId: string;
  /** The config's team, or null/absent for the org-level config. */
  teamId?: string | null;
  /** The content-key version the slice's leaf keys were cut under. */
  configKeyVersion: number;
  /** The store's CEK generation the grant was made under. */
  cekGeneration: number;
}

/** What a grant wraps: its leaf keys, the version they were cut from, and its policy keys. */
export interface AgentGrantSlice {
  v: 1;
  slice: SliceKeys;
  /** The config version the slice was cut from. */
  baseVersion: number;
  /** The policy keys of the grant's own config and of the org-level config. */
  policy: RunSlicePolicyKey[];
  /**
   * The grant's intent key, base64 (agent-intents.ts): the executor seals each call's config change
   * under it for a person to approve. A grant without one has no way to return a change.
   */
  intentKey?: string;
  /**
   * The config's step key (advisory/step-digest.ts), as an interactive run's slice carries it: the executor computes
   * with it the fingerprint of a command it asks the grant's person to approve. It opens no part of the config and
   * makes no approval, which takes the person's passkey. A grant without one cannot ask.
   */
  stepKey?: RunSliceStepKey;
  /**
   * Set where the person ticked that this connection may ask them to delete an original: the one passkey whose signature
   * the executor takes for it, on the origin of the page that signs, and the connection's name as that page shows it.
   * Both were put here by the person's browser, so the account server can swap neither.
   */
  deletes?: AgentGrantDeletes;
}

export interface AgentGrantDeletes {
  key: PasskeyVerifyKey;
  connection: string;
}

/** A parsed bearer. */
export interface AgentBearer {
  grantId: string;
  secret: Uint8Array;
}

/** Draw a fresh agent secret `S` (32 random bytes). */
export function newAgentGrantSecret(): Uint8Array {
  return randomBytes(AGENT_GRANT_SECRET_BYTES);
}

/** The bearer form `rmcp_<grantId>.<base64url(S)>`. */
export function formatAgentBearer(grantId: string, secret: Uint8Array): string {
  assertGrantId(grantId);
  assertSecret('secret', secret);
  return `${AGENT_BEARER_PREFIX}${grantId}.${toBase64Url(secret)}`;
}

/**
 * Parse a bearer. Returns null for anything that is not exactly `rmcp_<grantId>.<base64url of 32 bytes>`:
 * a wrong prefix, an empty or malformed grant id, an empty secret, a body that is not canonical base64url,
 * or a secret of the wrong length.
 */
export function parseAgentBearer(bearer: string): AgentBearer | null {
  if (typeof bearer !== 'string' || !bearer.startsWith(AGENT_BEARER_PREFIX)) return null;
  const rest = bearer.slice(AGENT_BEARER_PREFIX.length);
  const dot = rest.indexOf('.');
  if (dot < 0) return null;
  const grantId = rest.slice(0, dot);
  const body = rest.slice(dot + 1);
  if (!GRANT_ID_RE.test(grantId) || body.length === 0) return null;
  const secret = fromBase64Url(body);
  if (!secret || secret.byteLength !== AGENT_GRANT_SECRET_BYTES) return null;
  return { grantId, secret };
}

/** `authTag = HMAC-SHA256(S, "rediacc-agent-grant-auth-v1")`, as base64url (43 characters). */
export async function deriveAuthTag(secret: Uint8Array): Promise<string> {
  assertSecret('secret', secret);
  const key = await crypto.subtle.importKey(
    'raw',
    buf(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const tag = await crypto.subtle.sign('HMAC', key, buf(utf8(AGENT_GRANT_INFO.AUTH)));
  return toBase64Url(new Uint8Array(tag));
}

/**
 * What the account server stores and compares: base64url of SHA-256 over the 32 raw bytes of `authTag`.
 * Rejects, as an async function does, on a tag that is not base64url of 32 bytes, so a malformed request never reaches the lookup; a caller awaits the call inside its try.
 */
export async function hashAuthTag(authTag: string): Promise<string> {
  const raw = typeof authTag === 'string' ? fromBase64Url(authTag) : null;
  if (!raw || raw.byteLength !== AGENT_GRANT_SECRET_BYTES) {
    throw new Error('authTag must be base64url of 32 bytes');
  }
  return toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', buf(raw))));
}

/** `K = HKDF-SHA256(S, salt = grantId, info = "rediacc-agent-grant-wrap-v1")`, 32 raw bytes. */
export function deriveAgentGrantKey(secret: Uint8Array, grantId: string): Promise<Uint8Array> {
  assertSecret('secret', secret);
  assertGrantId(grantId);
  return agentGrantHkdf(
    secret,
    utf8(grantId),
    utf8(AGENT_GRANT_INFO.WRAP),
    AGENT_GRANT_SECRET_BYTES
  );
}

/** The HKDF info of the slot key (see the header). */
export function agentGrantSlotInfo(
  binding: Pick<AgentGrantBinding, 'grantId' | 'storeId' | 'configId' | 'cekGeneration'>
): string {
  assertGrantId(binding.grantId);
  assertInteger('cekGeneration', binding.cekGeneration, 0);
  return [
    AGENT_GRANT_INFO.SLOT,
    binding.grantId,
    binding.storeId,
    String(binding.cekGeneration),
    binding.configId,
  ].join('|');
}

/** The slot key's 32 raw bytes, from `K` alone (see the header). */
export function deriveAgentGrantSlotKeyRaw(
  grantKey: Uint8Array,
  binding: Pick<AgentGrantBinding, 'grantId' | 'storeId' | 'configId' | 'cekGeneration'>
): Promise<Uint8Array> {
  assertSecret('K', grantKey);
  return agentGrantHkdf(
    grantKey,
    utf8(binding.grantId),
    utf8(agentGrantSlotInfo(binding)),
    AGENT_GRANT_SECRET_BYTES
  );
}

/** The additional authenticated data of a grant's slice wrap. */
export function agentGrantWrapAad(binding: AgentGrantBinding): Uint8Array {
  assertGrantId(binding.grantId);
  assertInteger('configKeyVersion', binding.configKeyVersion, 1);
  assertInteger('cekGeneration', binding.cekGeneration, 0);
  const body = canonicalize({
    grantId: binding.grantId,
    storeId: binding.storeId,
    configId: binding.configId,
    teamId: binding.teamId ?? null,
    configKeyVersion: binding.configKeyVersion,
    cekGeneration: binding.cekGeneration,
  });
  return concat(utf8(`${AGENT_GRANT_INFO.WRAP_AAD}\0`), body);
}

async function slotKey(
  secret: Uint8Array,
  binding: AgentGrantBinding,
  usage: 'encrypt' | 'decrypt'
): Promise<CryptoKey> {
  const grantKey = await deriveAgentGrantKey(secret, binding.grantId);
  const raw = await deriveAgentGrantSlotKeyRaw(grantKey, binding);
  grantKey.fill(0);
  try {
    return await crypto.subtle.importKey('raw', buf(raw), { name: 'AES-GCM', length: 256 }, false, [
      usage,
    ]);
  } finally {
    raw.fill(0);
  }
}

function sliceFitsBinding(slice: SliceKeys, binding: AgentGrantBinding): boolean {
  return (
    slice.storeId === binding.storeId &&
    slice.configId === binding.configId &&
    (slice.teamId ?? null) === (binding.teamId ?? null) &&
    slice.configKeyVersion === binding.configKeyVersion
  );
}

/**
 * Wrap a grant's slice under its slot key. Runs in the browser, which holds `S` and cuts the slice
 * from the content key it opened. Returns base64(iv + ciphertext).
 */
export async function wrapSliceForAgentGrant(
  grantSlice: AgentGrantSlice,
  secret: Uint8Array,
  binding: AgentGrantBinding
): Promise<string> {
  assertSecret('secret', secret);
  if (!sliceFitsBinding(grantSlice.slice, binding)) {
    throw new Error(
      "A grant slice must be cut for the grant's own config and content-key version."
    );
  }
  const key = await slotKey(secret, binding, 'encrypt');
  const plaintext = utf8(JSON.stringify(grantSlice));
  try {
    return await aesEncryptToString(key, plaintext, agentGrantWrapAad(binding));
  } finally {
    plaintext.fill(0);
  }
}

/**
 * Unwrap a grant's slice. Runs in the executor, which holds `S` for the request and the
 * `agent-session` answer (the wrap and its binding).
 *
 * @throws Error when `S` is not 32 bytes.
 * @throws ConfigIntegrityError when the wrap does not open under this grant's slot key and binding,
 *   or opens to a slice of another config or content-key version.
 */
export async function unwrapSliceForAgentGrant(
  wrappedSlice: string,
  secret: Uint8Array,
  binding: AgentGrantBinding
): Promise<AgentGrantSlice> {
  assertSecret('secret', secret);
  const key = await slotKey(secret, binding, 'decrypt');
  let plaintext: Uint8Array;
  try {
    plaintext = await aesDecryptFromString(key, wrappedSlice, agentGrantWrapAad(binding));
  } catch {
    throw new ConfigIntegrityError(
      'Agent grant slice integrity check failed: the wrapped slice was not sealed for this grant, config and CEK generation.'
    );
  }
  let parsed: AgentGrantSlice;
  try {
    parsed = parseAgentGrantSlice(JSON.parse(new TextDecoder().decode(plaintext)));
  } catch (error) {
    throw new ConfigIntegrityError(
      `Agent grant slice integrity check failed: ${(error as Error).message}`
    );
  } finally {
    plaintext.fill(0);
  }
  if (!sliceFitsBinding(parsed.slice, binding)) {
    throw new ConfigIntegrityError(
      'Agent grant slice integrity check failed: the slice names another config or content-key version than its grant.'
    );
  }
  return parsed;
}

/** The `deletes` of a slice, read strictly: a malformed one is a fault of the slice, never a connection without the tick. */
function deletesOf(raw: unknown): { deletes?: AgentGrantDeletes } {
  if (raw === undefined) return {};
  const { key, connection } = (raw ?? {}) as { key?: unknown; connection?: unknown };
  if (!isPasskeyVerifyKey(key) || typeof connection !== 'string') {
    throw new Error('A grant slice names the passkey of its deletes in another form.');
  }
  return { deletes: { key, connection } };
}

/** Parse a grant slice from JSON input, or throw a plain Error naming what is wrong. */
export function parseAgentGrantSlice(raw: unknown): AgentGrantSlice {
  if (raw === null || typeof raw !== 'object' || (raw as { v?: unknown }).v !== 1) {
    throw new Error('A grant slice must be a v1 object.');
  }
  const run = parseRunSlice({ ...(raw as object), expiresAt: 0 });
  const { intentKey } = raw as { intentKey?: unknown };
  if (intentKey !== undefined) {
    if (typeof intentKey !== 'string') throw new Error('A grant slice intent key must be base64.');
    parseAgentIntentKey(intentKey);
  }
  return {
    v: 1,
    slice: parseSliceKeys(run.slice),
    baseVersion: run.baseVersion,
    policy: run.policy,
    ...(intentKey === undefined ? {} : { intentKey }),
    // Refused above when it names another config or content-key version than the leaf keys.
    ...(run.stepKey === undefined ? {} : { stepKey: run.stepKey }),
    ...deletesOf((raw as { deletes?: unknown }).deletes),
  };
}
