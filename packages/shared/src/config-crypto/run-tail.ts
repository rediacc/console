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

/** HKDF info prefix of one run's sealed-arguments key, derived from the same tail scope key (D11). */
export const RUN_ARGS_INFO = 'rediacc/run-args/v1';
/**
 * The marker a sealed argument object starts with. The sealer always writes it, but nothing stops a
 * plaintext value from starting with it too: the marker and {@link isSealedRunArgs}'s shape check
 * catch a client that sends plaintext by mistake, and only the AEAD seal keeps a secret from the
 * server, which holds no key and cannot tell a crafted value from a seal.
 */
export const RUN_ARGS_PREFIX = 'rra1.';
/** Longest argument object sealed, in UTF-8 bytes of its JSON; a longer one is stored truncated. */
export const RUN_ARGS_MAX_BYTES = 1024;
/** AES-GCM iv and tag bytes around a sealed object's ciphertext. */
const RUN_ARGS_IV_BYTES = 12;
const RUN_ARGS_TAG_BYTES = 16;
/** Shortest object sealed: `{"v":1}`. */
const RUN_ARGS_MIN_BYTES = 7;
/** Longest sealed form: the marker plus base64 of the iv, the plaintext cap and the GCM tag. */
export const RUN_ARGS_MAX_SEALED_CHARS =
  RUN_ARGS_PREFIX.length +
  Math.ceil((RUN_ARGS_IV_BYTES + RUN_ARGS_MAX_BYTES + RUN_ARGS_TAG_BYTES) / 3) * 4;

/** The argument object a run records: masked values only. */
export interface RunArgs {
  v: 1;
  /** Positional values by name, secrets already masked. */
  positionals?: Record<string, unknown>;
  /** Option values by long name, secrets already masked; a value is null in the truncated form. */
  params?: Record<string, unknown>;
  /** The object was over the cap: option values were dropped. */
  truncated?: true;
}

function argsKey(scopeKey: Uint8Array, orgId: string, runId: string): Promise<CryptoKey> {
  return hkdfDeriveKey(
    scopeKey,
    new Uint8Array(0),
    `${RUN_ARGS_INFO}\0${JSON.stringify([orgId, runId])}`
  );
}

function argsAad(orgId: string, runId: string): Uint8Array {
  return encoder.encode(`${RUN_ARGS_INFO}\0${JSON.stringify([orgId, runId])}`);
}

function jsonBytes(value: unknown): number {
  return encoder.encode(JSON.stringify(value)).byteLength;
}

/** The object to seal: whole when its JSON fits the cap, else every option value dropped, else the positionals too. */
export function boundRunArgs(args: Omit<RunArgs, 'v' | 'truncated'>): RunArgs {
  const whole: RunArgs = { v: 1, ...args };
  if (jsonBytes(whole) <= RUN_ARGS_MAX_BYTES) return whole;
  const names = Object.fromEntries(Object.keys(args.params ?? {}).map((key) => [key, null]));
  const dropped: RunArgs = {
    v: 1,
    truncated: true,
    params: names,
    ...(args.positionals ? { positionals: args.positionals } : {}),
  };
  return jsonBytes(dropped) <= RUN_ARGS_MAX_BYTES ? dropped : { v: 1, truncated: true };
}

/** Seal a run's masked arguments under its tail scope key: `rra1.` + base64(iv + ciphertext). */
export async function sealRunArgs(
  scopeKey: Uint8Array,
  orgId: string,
  runId: string,
  args: Omit<RunArgs, 'v' | 'truncated'>
): Promise<string> {
  return (
    RUN_ARGS_PREFIX +
    (await aesEncryptToString(
      await argsKey(scopeKey, orgId, runId),
      encoder.encode(JSON.stringify(boundRunArgs(args))),
      argsAad(orgId, runId)
    ))
  );
}

/**
 * Whether `value` has the shape of a sealed argument object without opening it: the marker, then
 * padded base64 decoding to an iv, a GCM tag and between the smallest object and the 1 KiB cap. A
 * shape check only (see {@link RUN_ARGS_PREFIX}): it refuses plaintext sent by mistake, not a forgery.
 */
export function isSealedRunArgs(value: string): boolean {
  if (!value.startsWith(RUN_ARGS_PREFIX) || value.length > RUN_ARGS_MAX_SEALED_CHARS) return false;
  const body = value.slice(RUN_ARGS_PREFIX.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body) || body.length % 4 !== 0) return false;
  const padding = body.length - body.replace(/=+$/, '').length;
  const ciphertext = (body.length / 4) * 3 - padding - RUN_ARGS_IV_BYTES - RUN_ARGS_TAG_BYTES;
  return ciphertext >= RUN_ARGS_MIN_BYTES && ciphertext <= RUN_ARGS_MAX_BYTES;
}

/** Open sealed arguments with the tail scope key. Throws when the key, the org or the run id differ. */
export async function openRunArgs(
  scopeKey: Uint8Array,
  orgId: string,
  runId: string,
  sealed: string
): Promise<RunArgs> {
  if (!sealed.startsWith(RUN_ARGS_PREFIX)) throw new Error('Not a sealed run argument object');
  const plaintext = await aesDecryptFromString(
    await argsKey(scopeKey, orgId, runId),
    sealed.slice(RUN_ARGS_PREFIX.length),
    argsAad(orgId, runId)
  );
  try {
    return JSON.parse(decoder.decode(plaintext)) as RunArgs;
  } finally {
    plaintext.fill(0);
  }
}

/** Open sealed arguments with the CEK (the browser's path), like {@link openRunTailWithCek}. */
export async function openRunArgsWithCek(
  cek: Uint8Array,
  orgId: string,
  runId: string,
  sealed: string
): Promise<RunArgs> {
  const scopeKey = await deriveRunTailScopeKey(cek, orgId, runTailScopeOf(runId));
  try {
    return await openRunArgs(scopeKey, orgId, runId, sealed);
  } finally {
    scopeKey.fill(0);
  }
}
