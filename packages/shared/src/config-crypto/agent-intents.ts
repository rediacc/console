/**
 * Sealed config changes of an agent grant (PLAN-config-unlock-security Design E4, E7).
 *
 * A grant holds leaf keys and never a content key, so a call that changes the config cannot push.
 * The executor returns the call's change as write intents, and a person approves them in the portal
 * before anything is saved. Between the executor and that person the intents rest on the account
 * server, so they travel sealed under a key only the executor of the call and a holder of the CEK
 * can derive:
 *
 *   intent key = the leaf key of the pseudo-pointer `#agent-intents/<grantId>` (leaf-keys.ts
 *                `deriveLeafKeyBytes`), bound to the grant's store, config, team and content-key version.
 *
 * No section pointer starts with `#`, so the intent key is no leaf's key. The browser derives it
 * when the grant is created and wraps it into the grant's slice beside the leaf keys
 * (`AgentGrantSlice.intentKey`); the executor unwraps it with the bearer, seals each call's intents
 * under it, and the browser derives it again from the content key to open them. A content-key
 * rotation retires it with every leaf key.
 *
 * The seal is AES-256-GCM over the intents JSON with AAD binding the grant, store, config, team,
 * content-key version and the call's request id, so the account server cannot move a sealed set to
 * another grant or call, or relabel it, without the open failing.
 */

import { aesDecryptFromString, aesEncryptToString, fromBase64 } from './aes.js';
import { canonicalize } from './canonical.js';
import { ConfigIntegrityError } from './errors.js';
import { deriveLeafKeyBytes, type LeafKeyBinding } from './leaf-keys.js';

/** Domain separation of the intent key pointer and of the seal AAD. */
export const AGENT_INTENT_INFO = {
  POINTER_PREFIX: '#agent-intents/',
  AAD: 'rediacc-agent-grant-intents-v1',
} as const;

/** Length in bytes of an intent key. */
export const AGENT_INTENT_KEY_BYTES = 32;

/** What one sealed intent set is bound to. */
export interface AgentIntentBinding {
  grantId: string;
  storeId: string;
  configId: string;
  /** The config's team, or null/absent for the org-level config. */
  teamId?: string | null;
  /** The content-key version the grant's slice was cut under. */
  configKeyVersion: number;
  /** The MCP call that produced the intents. */
  requestId: string;
}

const GRANT_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

function buf(data: Uint8Array): ArrayBuffer {
  if (data.byteOffset === 0 && data.byteLength === data.buffer.byteLength) {
    return data.buffer as ArrayBuffer;
  }
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

/** The pseudo-pointer the intent key of `grantId` derives from. */
export function agentIntentKeyPointer(grantId: string): string {
  if (!GRANT_ID_RE.test(grantId)) {
    throw new Error('grantId must be 1-128 characters of [A-Za-z0-9_-]');
  }
  return `${AGENT_INTENT_INFO.POINTER_PREFIX}${grantId}`;
}

/**
 * The raw intent key of one grant, derived from the config's content key. Runs in the browser: at
 * grant creation (to wrap into the slice) and when it opens the grant's sealed intents.
 */
export function deriveAgentIntentKey(
  contentKey: CryptoKey,
  binding: LeafKeyBinding,
  grantId: string
): Promise<Uint8Array> {
  return deriveLeafKeyBytes(contentKey, binding, agentIntentKeyPointer(grantId));
}

/** The additional authenticated data of one sealed intent set. */
export function agentIntentAad(binding: AgentIntentBinding): Uint8Array {
  agentIntentKeyPointer(binding.grantId);
  if (!Number.isInteger(binding.configKeyVersion) || binding.configKeyVersion < 1) {
    throw new Error(`configKeyVersion must be an integer >= 1 (got ${binding.configKeyVersion})`);
  }
  if (typeof binding.requestId !== 'string' || binding.requestId.length === 0) {
    throw new Error('requestId must be a non-empty string');
  }
  const body = canonicalize({
    grantId: binding.grantId,
    storeId: binding.storeId,
    configId: binding.configId,
    teamId: binding.teamId ?? null,
    configKeyVersion: binding.configKeyVersion,
    requestId: binding.requestId,
  });
  const domain = new TextEncoder().encode(`${AGENT_INTENT_INFO.AAD}\0`);
  const out = new Uint8Array(domain.byteLength + body.byteLength);
  out.set(domain, 0);
  out.set(body, domain.byteLength);
  return out;
}

/** Decode a base64 intent key, or throw when it is not 32 bytes. */
export function parseAgentIntentKey(text: string): Uint8Array {
  let bytes: Uint8Array;
  try {
    bytes = fromBase64(text);
  } catch {
    throw new Error('An intent key must be base64.');
  }
  if (bytes.byteLength !== AGENT_INTENT_KEY_BYTES) {
    throw new Error(`An intent key must be ${AGENT_INTENT_KEY_BYTES} bytes.`);
  }
  return bytes;
}

function importIntentKey(raw: Uint8Array, usage: 'encrypt' | 'decrypt'): Promise<CryptoKey> {
  if (raw.byteLength !== AGENT_INTENT_KEY_BYTES) {
    throw new Error(`An intent key must be ${AGENT_INTENT_KEY_BYTES} bytes.`);
  }
  return crypto.subtle.importKey('raw', buf(raw), { name: 'AES-GCM', length: 256 }, false, [usage]);
}

/**
 * Seal one call's write intents under the grant's intent key. Runs in the executor, which unwrapped
 * the key from the grant's slice. Returns base64(iv + ciphertext).
 */
export async function sealAgentIntents(
  intentKey: Uint8Array,
  intents: unknown,
  binding: AgentIntentBinding
): Promise<string> {
  const key = await importIntentKey(intentKey, 'encrypt');
  const plaintext = new TextEncoder().encode(JSON.stringify(intents));
  try {
    return await aesEncryptToString(key, plaintext, agentIntentAad(binding));
  } finally {
    plaintext.fill(0);
  }
}

/**
 * Open one sealed intent set. Returns the parsed JSON; the caller checks its shape (config-slices
 * `parseWriteIntents`).
 *
 * @throws ConfigIntegrityError when the seal does not open under this key and binding.
 */
export async function openAgentIntents(
  intentKey: Uint8Array,
  sealed: string,
  binding: AgentIntentBinding
): Promise<unknown> {
  const key = await importIntentKey(intentKey, 'decrypt');
  // A malformed binding is the caller's error, not an integrity failure, so it throws before the try.
  const aad = agentIntentAad(binding);
  let plaintext: Uint8Array;
  try {
    plaintext = await aesDecryptFromString(key, sealed, aad);
  } catch {
    throw new ConfigIntegrityError(
      'Agent grant config change integrity check failed: the change was not sealed for this grant, config and call.'
    );
  }
  try {
    return JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    throw new ConfigIntegrityError(
      'Agent grant config change integrity check failed: the opened change is not JSON.'
    );
  } finally {
    plaintext.fill(0);
  }
}
