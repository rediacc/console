/**
 * Sealed run-result object (agent/plans/PLAN-run-result-store.md RS1).
 *
 * When a run ends the executor seals its structured result (the command's printed output, cut at
 * RUN_RESULT_MAX_BYTES with a partial mark) and its output tail (the last RUN_RESULT_TAIL_MAX_BYTES)
 * into one object, stored in R2 under {@link runResultObjectKey} beside a pointer row, so the
 * account server keeps a run's result without ever reading it. The key is an HKDF subkey of the
 * run's result scope key (scoped-keys.ts `deriveRunResultScopeKey`: `run:<runId>` for a console
 * command, `conversation:<id>` for an AI chat's runs), which the browser derives from the CEK and
 * hands the executor beside the request; the executor never holds the CEK. The browser, and a
 * teammate on another device, opens the object with the CEK from the run id alone. The AAD binds
 * the ciphertext to its org, run and CEK generation: an object copied onto another run, another
 * org or across a CEK rotation fails to open.
 *
 * The plaintext is a one-line JSON header (format version, the result's byte length or null, the
 * two partial marks), a newline, then the result bytes and the tail bytes. Framing the text instead
 * of JSON-escaping it keeps the sealed size bounded by the two caps alone
 * ({@link RUN_RESULT_MAX_SEALED_CHARS}), whatever characters the output holds.
 *
 * Web Crypto only, so it runs in Node, Workers and browsers.
 */

import { aesDecryptFromString, aesEncryptToString } from './aes.js';
import { hkdfDeriveKey } from './hkdf.js';
import { deriveRunResultScopeKey, runTailScopeOf } from './scoped-keys.js';

/** HKDF info prefix of one run's result key, derived from its result scope key. */
export const RUN_RESULT_INFO = 'rediacc/run-result/v1';
/** Largest structured result kept, in UTF-8 bytes (the live page's RAW_FOR_PAGE_LIMIT). */
export const RUN_RESULT_MAX_BYTES = 256 * 1024;
/** Largest output tail kept, in UTF-8 bytes (the 8 KiB the run row kept before). */
export const RUN_RESULT_TAIL_MAX_BYTES = 8 * 1024;
/** The R2 key prefix of every run-result object. */
export const RUN_RESULT_KEY_PREFIX = 'run/';

/** The run an object belongs to; every field is bound into the AAD. */
export interface RunResultContext {
  orgId: string;
  runId: string;
  /** The CEK generation the run's scope key was derived under. */
  cekGeneration: number;
}

/** What the executor hands the sealer: the whole texts, cut here. */
export interface RunResultInput {
  /** The structured result (the command's printed output, usually JSON), or null when it has none. */
  result: string | null;
  /** The run's output; only its last {@link RUN_RESULT_TAIL_MAX_BYTES} are kept. */
  tail: string;
}

/** An opened object. */
export interface RunResult {
  result: string | null;
  /** The result was over {@link RUN_RESULT_MAX_BYTES} and was cut, keeping its head. */
  resultPartial: boolean;
  tail: string;
  /** The output was over {@link RUN_RESULT_TAIL_MAX_BYTES} and was cut, keeping its end. */
  tailPartial: boolean;
}

interface Header {
  v: 1;
  /** Byte length of the result after the header, or null for no result. */
  resultBytes: number | null;
  resultPartial: boolean;
  tailPartial: boolean;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const NEWLINE = 0x0a;

/** Longest header line, newline included: the widest values of every field. */
const HEADER_MAX_BYTES =
  encoder.encode(
    JSON.stringify({
      v: 1,
      resultBytes: RUN_RESULT_MAX_BYTES,
      resultPartial: false,
      tailPartial: false,
    } satisfies Header)
  ).length + 1;
/** Largest plaintext a seal produces. */
export const RUN_RESULT_MAX_PLAINTEXT_BYTES =
  HEADER_MAX_BYTES + RUN_RESULT_MAX_BYTES + RUN_RESULT_TAIL_MAX_BYTES;
/** AES-GCM iv and tag bytes around the ciphertext. */
const SEAL_OVERHEAD_BYTES = 12 + 16;
/** Longest sealed form, base64 of iv + ciphertext + tag: the bound an upload route enforces. */
export const RUN_RESULT_MAX_SEALED_CHARS =
  Math.ceil((RUN_RESULT_MAX_PLAINTEXT_BYTES + SEAL_OVERHEAD_BYTES) / 3) * 4;

function assertGeneration(cekGeneration: number): void {
  if (!Number.isInteger(cekGeneration) || cekGeneration < 0) {
    throw new RangeError(`cekGeneration must be a non-negative integer, got ${cekGeneration}`);
  }
}

function resultKey(scopeKey: Uint8Array, ctx: RunResultContext): Promise<CryptoKey> {
  return hkdfDeriveKey(
    scopeKey,
    new Uint8Array(0),
    `${RUN_RESULT_INFO}\0${JSON.stringify([ctx.orgId, ctx.runId])}`
  );
}

function resultAad(ctx: RunResultContext): Uint8Array {
  assertGeneration(ctx.cekGeneration);
  // JSON keeps the tuple unambiguous when an id contains a separator.
  return encoder.encode(JSON.stringify([ctx.orgId, ctx.runId, ctx.cekGeneration]));
}

/** The first `max` bytes of `bytes`, moved back off a UTF-8 continuation so a character is never split. */
function cutKeepingHead(bytes: Uint8Array, max: number): Uint8Array {
  if (bytes.length <= max) return bytes;
  let end = max;
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--;
  return bytes.subarray(0, end);
}

/** The last `max` bytes of `bytes`, moved forward past UTF-8 continuation bytes. */
function cutKeepingEnd(bytes: Uint8Array, max: number): Uint8Array {
  if (bytes.length <= max) return bytes;
  let start = bytes.length - max;
  while (start < bytes.length && (bytes[start] & 0xc0) === 0x80) start++;
  return bytes.subarray(start);
}

function frame(input: RunResultInput): Uint8Array {
  const wholeResult = input.result === null ? null : encoder.encode(input.result);
  const result = wholeResult && cutKeepingHead(wholeResult, RUN_RESULT_MAX_BYTES);
  const wholeTail = encoder.encode(input.tail);
  const tail = cutKeepingEnd(wholeTail, RUN_RESULT_TAIL_MAX_BYTES);
  const header: Header = {
    v: 1,
    resultBytes: result ? result.length : null,
    resultPartial: !!wholeResult && result !== null && result.length < wholeResult.length,
    tailPartial: tail.length < wholeTail.length,
  };
  const head = encoder.encode(`${JSON.stringify(header)}\n`);
  const out = new Uint8Array(head.length + (result?.length ?? 0) + tail.length);
  out.set(head, 0);
  if (result) out.set(result, head.length);
  out.set(tail, head.length + (result?.length ?? 0));
  return out;
}

function isHeader(value: unknown): value is Header {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const h = value as Record<string, unknown>;
  return (
    h.v === 1 &&
    (h.resultBytes === null ||
      (Number.isInteger(h.resultBytes) &&
        (h.resultBytes as number) >= 0 &&
        (h.resultBytes as number) <= RUN_RESULT_MAX_BYTES)) &&
    typeof h.resultPartial === 'boolean' &&
    typeof h.tailPartial === 'boolean'
  );
}

function unframe(plaintext: Uint8Array): RunResult {
  const at = plaintext.indexOf(NEWLINE);
  if (at < 0 || at >= HEADER_MAX_BYTES) throw new Error('Not a run-result object');
  const header: unknown = JSON.parse(decoder.decode(plaintext.subarray(0, at)));
  if (!isHeader(header)) throw new Error('Not a run-result object');
  const bodyStart = at + 1;
  const tailStart = bodyStart + (header.resultBytes ?? 0);
  if (tailStart > plaintext.length || plaintext.length - tailStart > RUN_RESULT_TAIL_MAX_BYTES) {
    throw new Error('Not a run-result object');
  }
  return {
    result:
      header.resultBytes === null ? null : decoder.decode(plaintext.subarray(bodyStart, tailStart)),
    resultPartial: header.resultPartial,
    tail: decoder.decode(plaintext.subarray(tailStart)),
    tailPartial: header.tailPartial,
  };
}

/**
 * Seal a run's result and tail under its result scope key: base64(iv + ciphertext + tag), at most
 * {@link RUN_RESULT_MAX_SEALED_CHARS}. A result over 256 KiB is cut keeping its head, a tail over
 * 8 KiB keeping its end, each marked partial.
 */
export async function sealRunResult(
  scopeKey: Uint8Array,
  ctx: RunResultContext,
  input: RunResultInput
): Promise<string> {
  const aad = resultAad(ctx);
  const plaintext = frame(input);
  try {
    return await aesEncryptToString(await resultKey(scopeKey, ctx), plaintext, aad);
  } finally {
    plaintext.fill(0);
  }
}

/**
 * Open a sealed object with its result scope key. Throws when the key, the org, the run id, the CEK
 * generation or the ciphertext differ from the sealing call's.
 */
export async function openRunResult(
  scopeKey: Uint8Array,
  ctx: RunResultContext,
  sealed: string
): Promise<RunResult> {
  const aad = resultAad(ctx);
  const plaintext = await aesDecryptFromString(await resultKey(scopeKey, ctx), sealed, aad);
  try {
    return unframe(plaintext);
  } finally {
    plaintext.fill(0);
  }
}

async function withScopeKey<T>(
  cek: Uint8Array,
  ctx: RunResultContext,
  use: (scopeKey: Uint8Array) => Promise<T>
): Promise<T> {
  const scopeKey = await deriveRunResultScopeKey(cek, ctx.orgId, runTailScopeOf(ctx.runId));
  try {
    return await use(scopeKey);
  } finally {
    scopeKey.fill(0);
  }
}

/** Seal with the CEK: the result scope key is derived from the run id (the browser's and tests' path). */
export function sealRunResultWithCek(
  cek: Uint8Array,
  ctx: RunResultContext,
  input: RunResultInput
): Promise<string> {
  return withScopeKey(cek, ctx, (scopeKey) => sealRunResult(scopeKey, ctx, input));
}

/** Open with the CEK: the result scope key is derived from the run id (the browser's path). */
export function openRunResultWithCek(
  cek: Uint8Array,
  ctx: RunResultContext,
  sealed: string
): Promise<RunResult> {
  return withScopeKey(cek, ctx, (scopeKey) => openRunResult(scopeKey, ctx, sealed));
}

function assertKeyPart(name: string, value: string): void {
  if (value === '' || value === '.' || value === '..' || value.includes('/')) {
    throw new RangeError(`${name} cannot form an object key part: ${JSON.stringify(value)}`);
  }
}

/** The R2 key of one upload attempt of a run's object: `run/<orgId>/<runId>/<attempt>`. */
export function runResultObjectKey(orgId: string, runId: string, attempt: string): string {
  assertKeyPart('orgId', orgId);
  assertKeyPart('runId', runId);
  assertKeyPart('attempt', attempt);
  return `${RUN_RESULT_KEY_PREFIX}${orgId}/${runId}/${attempt}`;
}
