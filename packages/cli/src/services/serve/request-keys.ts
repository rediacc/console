/**
 * The scoped keys a request hands the executor (PLAN-config-unlock-security Design E4).
 *
 * A session holds no key (PLAN-config-modes D1). A client seals the keys one request needs beside
 * it (shared config-crypto scoped-keys.ts): the tail scope key of the run's output tail, and the key
 * of the AI conversation a turn records into. They are read here, from the request's sealed context,
 * only for the scope they were cut for: a tail key serves a run whose id falls in its scope, a
 * conversation key the conversation, owner and CEK generation it names. Anything else is no key at
 * all, and a request that carries none is not recorded.
 */

import {
  type AiConversationScope,
  type ConversationKeyGrant,
  fromBase64,
  runTailScopeOf,
} from '@rediacc/shared/config-crypto';
import { sealedContextOf } from './sealed-channel.js';

/** A reader of one key, read at sealing time so no recorder holds key material. */
export type KeyReader = () => Promise<Uint8Array | undefined>;

/** What a key reader needs to know about its request. */
export interface KeySource {
  request: Request | undefined;
}

/**
 * The tail scope key of run `runId`: the one the request carries when its scope covers the run.
 * Undefined when there is none, and the run's tail is then not stored.
 */
export function tailKeyReader(source: KeySource, runId: string): KeyReader {
  const scope = runTailScopeOf(runId);
  return () => {
    const tail = source.request ? sealedContextOf(source.request)?.keys?.tail : undefined;
    return Promise.resolve(tail?.scope === scope ? fromBase64(tail.key) : undefined);
  };
}

/**
 * The result scope key of run `runId` and the CEK generation it was derived under: the one the
 * request carries when its scope covers the run. Undefined when there is none, and the run then
 * uploads no result object.
 */
export function resultKeyReader(
  source: KeySource,
  runId: string
): () => Promise<{ key: Uint8Array; cekGeneration: number } | undefined> {
  const scope = runTailScopeOf(runId);
  return () => {
    const result = source.request ? sealedContextOf(source.request)?.keys?.result : undefined;
    return Promise.resolve(
      result?.scope === scope
        ? { key: fromBase64(result.key), cekGeneration: result.cekGeneration }
        : undefined
    );
  };
}

/**
 * The key of the AI conversation `scope` names: the one the request carries for exactly that
 * conversation, owner and CEK generation, else undefined.
 */
export function conversationKeyReader(source: KeySource, scope: AiConversationScope): KeyReader {
  return () => {
    const sealed = source.request ? sealedContextOf(source.request) : undefined;
    return Promise.resolve(carriedConversationKey(sealed?.keys?.conversation, scope));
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

/**
 * Whether the request carries a conversation key cut for another conversation or another owner than `scope`, which is
 * what the account server named for the turn. The page chose an owner the account does not know, or still holds a
 * conversation as its own that is somebody else's: nothing of such a turn could be saved. A request with no conversation
 * key is no mismatch.
 */
export function carriesForeignConversationKey(
  request: Request | undefined,
  scope: { userId: string; conversationId: string }
): boolean {
  const grant = request ? sealedContextOf(request)?.keys?.conversation : undefined;
  if (!grant) return false;
  return grant.userId !== scope.userId || grant.conversationId !== scope.conversationId;
}

/** The CEK generation the request's conversation key was cut at, when it carries one. */
export function conversationGenerationOf(request: Request | undefined): number | undefined {
  return request ? sealedContextOf(request)?.keys?.conversation?.cekGeneration : undefined;
}
