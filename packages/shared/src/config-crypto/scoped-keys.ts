/**
 * Scoped keys (PLAN-config-unlock-security Design E4): the keys a hosted executor holds in place of
 * the CEK, each derived from the CEK for one scope and handed over sealed beside the one request
 * that needs it (exec-transport.ts `SealedRequestPayload.keys`).
 *
 *   - A run tail scope key seals the output tails of the runs of one scope: `run:<runId>` for a
 *     console command (one run), `conversation:<conversationId>` for the commands an AI chat runs
 *     (their run ids are `<conversationId>:<toolCallId>`, serve/ai-chat-tools.ts `toolRequestId`).
 *     The browser opens a tail from its run id alone: the scope is read from the id.
 *   - A run result scope key seals the run-result objects (run-result.ts: the structured result
 *     and the tail of one run, kept in R2) of the same scopes, under its own info string, so a
 *     tail key opens no result object and a result key no tail.
 *   - A conversation key seals the messages and title of one AI conversation, for one owner and CEK
 *     generation (ai/seal.ts).
 *
 * Each key is HKDF-SHA256 over the CEK with an info string that names its purpose and its whole
 * scope, so a key of one run or conversation derives nothing of another, and none of them opens a
 * config. Only the holder of the CEK (the browser's session custodian) derives them.
 *
 * Web Crypto only, so it runs in Node, Workers and browsers.
 */

import { fromBase64, toBase64 } from './aes.js';
import { cekIkmKey } from './cek-companions.js';
import { hkdfDeriveRaw } from './hkdf.js';

/** HKDF info prefix of a run tail scope key. */
export const RUN_TAIL_SCOPE_INFO = 'rediacc/run-tail-scope/v2';
/** HKDF info prefix of a run result scope key (run-result.ts), derived beside the tail scope key. */
export const RUN_RESULT_SCOPE_INFO = 'rediacc/run-result-scope/v1';
/** HKDF info prefix of an unattended window's question-card key. */
export const UNATTENDED_CARD_KEY_INFO = 'rediacc/unattended-card/v1';

/** HKDF info prefix of an AI conversation key. */
export const AI_CONVERSATION_KEY_INFO = 'rediacc/ai-conversation-key/v2';

const EMPTY_SALT = new Uint8Array(0);
const KEY_BYTES = 32;

/** The tail scope of a run id: the conversation of an AI chat's run, else the run itself. */
export function runTailScopeOf(runId: string): string {
  const at = runId.indexOf(':');
  return at > 0 ? `conversation:${runId.slice(0, at)}` : `run:${runId}`;
}

/** The tail scope of the runs of one AI conversation. */
export function conversationTailScope(conversationId: string): string {
  return `conversation:${conversationId}`;
}

/** The run tail scope key of `scope` in `orgId` (32 bytes). */
export function deriveRunTailScopeKey(
  cek: Uint8Array,
  orgId: string,
  scope: string
): Promise<Uint8Array> {
  return hkdfDeriveRaw(
    cek,
    EMPTY_SALT,
    `${RUN_TAIL_SCOPE_INFO}\0${JSON.stringify([orgId, scope])}`
  );
}

/**
 * The run result scope key of `scope` in `orgId` (32 bytes). The scope is the tail scope of the
 * run id ({@link runTailScopeOf}), so whoever holds the CEK, a teammate on another device included,
 * derives the key that opens a run's result object from the run id alone.
 */
export function deriveRunResultScopeKey(
  cek: Uint8Array,
  orgId: string,
  scope: string
): Promise<Uint8Array> {
  return hkdfDeriveRaw(
    cek,
    EMPTY_SALT,
    `${RUN_RESULT_SCOPE_INFO}\0${JSON.stringify([orgId, scope])}`
  );
}

/** The conversation a key seals for; every field is part of its derivation. */
export interface AiConversationScope {
  orgId: string;
  /** The conversation's owner (the user whose conversation it is). */
  userId: string;
  conversationId: string;
  cekGeneration: number;
}

/** The key of one AI conversation (32 bytes). */
export function deriveAiConversationKey(
  cek: Uint8Array,
  scope: AiConversationScope
): Promise<Uint8Array> {
  if (!Number.isInteger(scope.cekGeneration) || scope.cekGeneration < 0) {
    return Promise.reject(
      new RangeError(`cekGeneration must be a non-negative integer, got ${scope.cekGeneration}`)
    );
  }
  return hkdfDeriveRaw(
    cek,
    EMPTY_SALT,
    `${AI_CONVERSATION_KEY_INFO}\0${JSON.stringify([
      scope.orgId,
      scope.userId,
      scope.conversationId,
      scope.cekGeneration,
    ])}`
  );
}

/**
 * The key an unattended window seals its held-call question cards under (ai/seal.ts
 * `sealUnattendedCard`). The conversation a card lands in is chosen by the account when the call is
 * held, after the window's slice was approved, so no conversation key can be cut in advance; the
 * card key is bound to the org and the window instead, and the card names its window so the
 * browser derives the same key. It opens the cards of that one window and nothing else.
 */
export async function deriveUnattendedCardKey(
  cek: CryptoKey | Uint8Array,
  scope: { orgId: string; windowId: string }
): Promise<Uint8Array> {
  const info = `${UNATTENDED_CARD_KEY_INFO}\0${JSON.stringify([scope.orgId, scope.windowId])}`;
  if (cek instanceof Uint8Array) return hkdfDeriveRaw(cek, EMPTY_SALT, info);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: EMPTY_SALT, info: new TextEncoder().encode(info) },
    await cekIkmKey(cek),
    KEY_BYTES * 8
  );
  return new Uint8Array(bits);
}

// ─── The wire form a sealed request carries ───────────────────────────────────

/** A run tail scope key as a sealed request carries it. */
export interface RunTailKeyGrant {
  scope: string;
  /** base64 of the 32 key bytes. */
  key: string;
}

/** A run result scope key as a sealed request carries it: the tail's form plus the CEK generation it was derived under. */
export interface RunResultKeyGrant extends RunTailKeyGrant {
  cekGeneration: number;
}

/** A conversation key as a sealed request carries it. */
export interface ConversationKeyGrant {
  conversationId: string;
  userId: string;
  cekGeneration: number;
  /** base64 of the 32 key bytes. */
  key: string;
}

/** The scoped keys one sealed request hands the executor, each for that request's own scope. */
export interface RequestKeys {
  v: 1;
  tail?: RunTailKeyGrant;
  /** The run result scope key of the same scope as `tail`, same wire form. */
  result?: RunResultKeyGrant;
  conversation?: ConversationKeyGrant;
}

/** A scoped-key bundle that does not parse. */
export class RequestKeysError extends Error {
  readonly code = 'REQUEST_KEYS_MALFORMED' as const;

  constructor(message: string) {
    super(message);
    this.name = 'RequestKeysError';
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isKeyText(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    return fromBase64(value).byteLength === KEY_BYTES;
  } catch {
    return false;
  }
}

function parseTail(raw: unknown, kind = 'run tail'): RunTailKeyGrant {
  if (!isPlainObject(raw) || typeof raw.scope !== 'string' || !isKeyText(raw.key)) {
    throw new RequestKeysError(`A ${kind} key grant names its scope and carries a 32-byte key.`);
  }
  return { scope: raw.scope, key: raw.key };
}

function parseResult(raw: unknown): RunResultKeyGrant {
  const grant = parseTail(raw, 'run result');
  const generation = (raw as Record<string, unknown>).cekGeneration;
  if (typeof generation !== 'number' || !Number.isInteger(generation) || generation < 0) {
    throw new RequestKeysError(
      'A run result key grant names the CEK generation its key was derived under.'
    );
  }
  return { ...grant, cekGeneration: generation };
}

function parseConversation(raw: unknown): ConversationKeyGrant {
  const ok =
    isPlainObject(raw) &&
    typeof raw.conversationId === 'string' &&
    typeof raw.userId === 'string' &&
    typeof raw.cekGeneration === 'number' &&
    Number.isInteger(raw.cekGeneration) &&
    raw.cekGeneration >= 0 &&
    isKeyText(raw.key);
  if (!ok) {
    throw new RequestKeysError(
      'A conversation key grant names its conversation, owner and CEK generation and carries a 32-byte key.'
    );
  }
  const { conversationId, userId, cekGeneration, key } = raw as unknown as ConversationKeyGrant;
  return { conversationId, userId, cekGeneration, key };
}

/** Parse a scoped-key bundle from JSON input; REQUEST_KEYS_MALFORMED when it does not parse. */
export function parseRequestKeys(raw: unknown): RequestKeys {
  if (!isPlainObject(raw) || raw.v !== 1) {
    throw new RequestKeysError('A scoped-key bundle must be a v1 object.');
  }
  return {
    v: 1,
    ...(raw.tail === undefined ? {} : { tail: parseTail(raw.tail) }),
    ...(raw.result === undefined ? {} : { result: parseResult(raw.result) }),
    ...(raw.conversation === undefined
      ? {}
      : { conversation: parseConversation(raw.conversation) }),
  };
}

/** The wire form of a run tail scope key (the bytes are read once, here). */
export function runTailKeyGrant(scope: string, key: Uint8Array): RunTailKeyGrant {
  return { scope, key: toBase64(key) };
}

/** The wire form of a run result scope key. */
export function runResultKeyGrant(
  scope: string,
  key: Uint8Array,
  cekGeneration: number
): RunResultKeyGrant {
  return { scope, key: toBase64(key), cekGeneration };
}

/** The wire form of a conversation key. */
export function conversationKeyGrant(
  scope: Omit<AiConversationScope, 'orgId'>,
  key: Uint8Array
): ConversationKeyGrant {
  return {
    conversationId: scope.conversationId,
    userId: scope.userId,
    cekGeneration: scope.cekGeneration,
    key: toBase64(key),
  };
}
