/**
 * Sealed run tail (agent/plans/PLAN-console-run-index.md D3).
 *
 * The executor seals the last RUN_TAIL_MAX_BYTES of a run's stdout and stderr under a key of that
 * one run, so the account server stores the tail without ever reading command output. The key is an
 * HKDF subkey of the run's tail scope key (scoped-keys.ts: `run:<runId>` for a console command,
 * `conversation:<id>` for an AI chat's runs), which the browser derives from the CEK and hands the
 * executor beside the request; the executor never holds the CEK. The browser opens a tail only
 * while the config is unlocked, deriving the scope from the run id. The AAD binds the ciphertext to
 * its run: a tail copied onto another run row fails to open.
 *
 * Web Crypto only, so it runs in Node, Workers and browsers.
 */

import { aesDecryptFromString, aesEncryptToString } from './aes.js';
import { hkdfDeriveKey } from './hkdf.js';
import { deriveRunTailScopeKey, runTailScopeOf } from './scoped-keys.js';

/** HKDF info prefix of one run's tail key, derived from its tail scope key. */
export const RUN_TAIL_INFO = 'rediacc/run-tail/v2';
/** Largest tail kept, in UTF-8 bytes. */
export const RUN_TAIL_MAX_BYTES = 8 * 1024;

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function tailKey(scopeKey: Uint8Array, orgId: string, runId: string): Promise<CryptoKey> {
  return hkdfDeriveKey(
    scopeKey,
    new Uint8Array(0),
    `${RUN_TAIL_INFO}\0${JSON.stringify([orgId, runId])}`
  );
}

function tailAad(orgId: string, runId: string): Uint8Array {
  // JSON keeps the pair unambiguous when an id contains the separator.
  return encoder.encode(JSON.stringify([orgId, runId]));
}

/**
 * Keep the last RUN_TAIL_MAX_BYTES of `bytes`, moving the cut forward past UTF-8 continuation bytes
 * so the kept tail starts on a character boundary.
 */
function cutFromFront(bytes: Uint8Array): Uint8Array {
  if (bytes.length <= RUN_TAIL_MAX_BYTES) return bytes;
  let start = bytes.length - RUN_TAIL_MAX_BYTES;
  while (start < bytes.length && (bytes[start] & 0xc0) === 0x80) start++;
  return bytes.subarray(start);
}

/**
 * Seal a run's output tail under its tail scope key: base64(iv + ciphertext). A text over 8 KiB is
 * cut from the front first.
 */
export async function sealRunTail(
  scopeKey: Uint8Array,
  orgId: string,
  runId: string,
  text: string
): Promise<string> {
  const plaintext = cutFromFront(encoder.encode(text));
  return aesEncryptToString(
    await tailKey(scopeKey, orgId, runId),
    plaintext,
    tailAad(orgId, runId)
  );
}

/** Open a sealed tail with its tail scope key. Throws when the key, the org or the run id differ. */
export async function openRunTail(
  scopeKey: Uint8Array,
  orgId: string,
  runId: string,
  sealed: string
): Promise<string> {
  const plaintext = await aesDecryptFromString(
    await tailKey(scopeKey, orgId, runId),
    sealed,
    tailAad(orgId, runId)
  );
  try {
    return decoder.decode(plaintext);
  } finally {
    plaintext.fill(0);
  }
}

/** Open a sealed tail with the CEK: the tail scope key is derived from the run id (the browser's path). */
export async function openRunTailWithCek(
  cek: Uint8Array,
  orgId: string,
  runId: string,
  sealed: string
): Promise<string> {
  const scopeKey = await deriveRunTailScopeKey(cek, orgId, runTailScopeOf(runId));
  try {
    return await openRunTail(scopeKey, orgId, runId, sealed);
  } finally {
    scopeKey.fill(0);
  }
}
