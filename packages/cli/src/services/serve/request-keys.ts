/**
 * The scoped keys a request hands the executor (PLAN-config-unlock-security Design E4).
 *
 * A sealed session holds no key. A client seals the keys one request needs beside it (shared
 * config-crypto scoped-keys.ts): the tail scope key of the run's output tail, and the key of the AI
 * conversation a turn records into. They are read here, from the request's sealed context, only for
 * the scope they were cut for: a tail key serves a run whose id falls in its scope, a conversation
 * key the conversation, owner and CEK generation it names. Anything else is no key at all.
 *
 * A v2 session (the unattended window's, which still holds the CEK) derives the same keys from its
 * CEK, so a run under it seals its tail as a sealed one does.
 */

import {
  type AiConversationScope,
  type ConversationKeyGrant,
  deriveAiConversationKey,
  deriveRunTailScopeKey,
  fromBase64,
  runTailScopeOf,
} from '@rediacc/shared/config-crypto';
import { sealedContextOf } from './sealed-channel.js';
import type { SessionPrincipal, SessionStore } from './sessions.js';

/** A reader of one key, read at sealing time so no recorder holds key material. */
export type KeyReader = () => Promise<Uint8Array | undefined>;

/** What a key reader needs to know about its request. */
export interface KeySource {
  request: Request | undefined;
  sessions: SessionStore;
  principal: SessionPrincipal;
  configSessionId: string | undefined;
}

/** The CEK bytes of the request's v2 session, when it names one the principal owns. */
function v2Cek(source: KeySource): Promise<Uint8Array | undefined> {
  try {
    const id = source.sessions.sessionForExec(source.principal, source.configSessionId);
    if (source.sessions.isSealed(id)) return Promise.resolve(undefined);
    return source.sessions.cekBytes(id);
  } catch {
    return Promise.resolve(undefined);
  }
}

/**
 * The tail scope key of run `runId`: the one the request carries when its scope covers the run, else
 * (an unsealed v2 session) the one its CEK derives. Undefined when there is none, and the run's
 * tail is then not stored.
 */
export function tailKeyReader(source: KeySource, runId: string): KeyReader {
  const scope = runTailScopeOf(runId);
  return async () => {
    const sealed = source.request ? sealedContextOf(source.request) : undefined;
    if (sealed) {
      const tail = sealed.keys?.tail;
      return tail?.scope === scope ? fromBase64(tail.key) : undefined;
    }
    const cek = await v2Cek(source);
    if (!cek) return undefined;
    try {
      return await deriveRunTailScopeKey(cek, source.principal.orgId, scope);
    } finally {
      cek.fill(0);
    }
  };
}

/**
 * The key of the AI conversation `scope` names: the one the request carries for exactly that
 * conversation, owner and CEK generation, else (a v2 session) the one its CEK derives.
 */
export function conversationKeyReader(source: KeySource, scope: AiConversationScope): KeyReader {
  return async () => {
    const sealed = source.request ? sealedContextOf(source.request) : undefined;
    if (sealed) return carriedConversationKey(sealed.keys?.conversation, scope);
    const cek = await v2Cek(source);
    if (!cek) return undefined;
    try {
      return await deriveAiConversationKey(cek, scope);
    } finally {
      cek.fill(0);
    }
  };
}

/** A carried conversation key, when it names exactly this conversation, owner and generation. */
function carriedConversationKey(
  grant: ConversationKeyGrant | undefined,
  scope: AiConversationScope
): Uint8Array | undefined {
  const fits =
    grant?.conversationId === scope.conversationId &&
    grant.userId === scope.userId &&
    grant.cekGeneration === scope.cekGeneration;
  return fits ? fromBase64(grant.key) : undefined;
}

/** The CEK generation the request's conversation key was cut at, when it carries one. */
export function conversationGenerationOf(request: Request | undefined): number | undefined {
  return request ? sealedContextOf(request)?.keys?.conversation?.cekGeneration : undefined;
}
