import { describe, expect, it } from 'vitest';
import {
  openAiMessage,
  openAiTitle,
  sealAiMessage,
  sealAiTitle,
  sealUnattendedCard,
  unattendedCardOf,
} from '../../ai/seal.js';
import {
  deriveSubjectKey,
  deriveSubjectKeyBytes,
  importSubjectKey,
  subjectHash,
} from '../../findings/babysit.js';
import { fromBase64 } from '../aes.js';
import { importNonExtractableCek } from '../cek-companions.js';
import { encodeJson, parseSealedRequestPayload } from '../exec-transport.js';
import { openRunResult, openRunResultWithCek, sealRunResult } from '../run-result.js';
import {
  conversationKeyGrant,
  deriveAiConversationKey,
  deriveRunResultScopeKey,
  deriveRunTailScopeKey,
  deriveUnattendedCardKey,
  parseRequestKeys,
  RequestKeysError,
  RUN_RESULT_SCOPE_INFO,
  RUN_TAIL_SCOPE_INFO,
  runResultKeyGrant,
  runTailKeyGrant,
  runTailScopeOf,
} from '../scoped-keys.js';

const cek = () => crypto.getRandomValues(new Uint8Array(32));
const CTX = { orgId: 'org-1', userId: 'u-1', conversationId: 'conv-a', cekGeneration: 3 };

describe('run tail scopes', () => {
  it('reads the scope from the run id: an AI chat run is its conversation, a console run itself', () => {
    expect(runTailScopeOf('3f2c-uuid')).toBe('run:3f2c-uuid');
    expect(runTailScopeOf('conv-a:toolu_1')).toBe('conversation:conv-a');
    expect(runTailScopeOf(':leading')).toBe('run::leading');
  });

  it('an object sealed under its result scope key opens with the CEK from the run id alone', async () => {
    const key = cek();
    const scope = await deriveRunResultScopeKey(key, 'org-1', runTailScopeOf('conv-a:t1'));
    const ctx = { orgId: 'org-1', runId: 'conv-a:t1', cekGeneration: 2 };
    const sealed = await sealRunResult(scope, ctx, { result: null, tail: 'line 1\nline 2' });
    expect((await openRunResultWithCek(key, ctx, sealed)).tail).toBe('line 1\nline 2');
    expect((await openRunResult(scope, ctx, sealed)).tail).toBe('line 1\nline 2');
  });

  it('a scope key opens nothing of another scope, and the CEK itself is not a result key', async () => {
    const key = cek();
    const convA = await deriveRunResultScopeKey(key, 'org-1', 'conversation:conv-a');
    const runX = await deriveRunResultScopeKey(key, 'org-1', 'run:x');
    const input = { result: null, tail: 'secret' };
    const ctx = (runId: string) => ({ orgId: 'org-1', runId, cekGeneration: 0 });
    // The conversation A key seals a run of conversation B: the browser derives B's key and it fails.
    const crossConv = await sealRunResult(convA, ctx('conv-b:t1'), input);
    await expect(openRunResultWithCek(key, ctx('conv-b:t1'), crossConv)).rejects.toThrow();
    // A run key sealing another run fails the same way.
    const crossRun = await sealRunResult(runX, ctx('y'), input);
    await expect(openRunResultWithCek(key, ctx('y'), crossRun)).rejects.toThrow();
    // An object sealed straight under the CEK does not open (the CEK is never a result key).
    const underCek = await sealRunResult(key, ctx('x'), input);
    await expect(openRunResultWithCek(key, ctx('x'), underCek)).rejects.toThrow();
    // Another org's key for the same scope differs.
    const otherOrg = await deriveRunResultScopeKey(key, 'org-2', 'run:x');
    expect(Array.from(otherOrg)).not.toEqual(Array.from(runX));
  });
});

describe('run result scopes', () => {
  it('derive beside the tail scope under their own info, per org and scope', async () => {
    expect(RUN_RESULT_SCOPE_INFO).toBe('rediacc/run-result-scope/v1');
    expect(RUN_RESULT_SCOPE_INFO).not.toBe(RUN_TAIL_SCOPE_INFO);
    const key = cek();
    const result = await deriveRunResultScopeKey(key, 'org-1', 'run:x');
    expect(result).toHaveLength(32);
    expect(Array.from(await deriveRunResultScopeKey(key, 'org-1', 'run:x'))).toEqual(
      Array.from(result)
    );
    expect(Array.from(await deriveRunTailScopeKey(key, 'org-1', 'run:x'))).not.toEqual(
      Array.from(result)
    );
    expect(Array.from(await deriveRunResultScopeKey(key, 'org-2', 'run:x'))).not.toEqual(
      Array.from(result)
    );
    expect(Array.from(await deriveRunResultScopeKey(key, 'org-1', 'run:y'))).not.toEqual(
      Array.from(result)
    );
    expect(Array.from(await deriveRunResultScopeKey(cek(), 'org-1', 'run:x'))).not.toEqual(
      Array.from(result)
    );
  });
});

describe('conversation keys', () => {
  it('a message and title sealed with the conversation key open with the key derived from the CEK', async () => {
    const key = cek();
    const conv = await deriveAiConversationKey(key, CTX);
    const place = { messageId: 'm1', parentId: null, seq: 0 };
    const body = await sealAiMessage(conv, CTX, place, { role: 'user', text: 'hi' });
    const title = await sealAiTitle(conv, CTX, 'Title');
    const again = await deriveAiConversationKey(key, CTX);
    expect(await openAiMessage(again, CTX, place, body)).toEqual({ role: 'user', text: 'hi' });
    expect(await openAiTitle(again, CTX, title)).toBe('Title');
  });

  it('every scope field changes the key, and a key of one conversation opens no other', async () => {
    const key = cek();
    const base = await deriveAiConversationKey(key, CTX);
    for (const changed of [
      { ...CTX, orgId: 'org-2' },
      { ...CTX, userId: 'u-2' },
      { ...CTX, conversationId: 'conv-b' },
      { ...CTX, cekGeneration: 4 },
    ]) {
      expect(Array.from(await deriveAiConversationKey(key, changed))).not.toEqual(Array.from(base));
    }
    const otherCtx = { ...CTX, conversationId: 'conv-b' };
    const place = { messageId: 'm1', parentId: null, seq: 0 };
    const sealedWithA = await sealAiMessage(base, otherCtx, place, { role: 'user', text: 'x' });
    const keyB = await deriveAiConversationKey(key, otherCtx);
    await expect(openAiMessage(keyB, otherCtx, place, sealedWithA)).rejects.toThrow();
    // A message sealed under the CEK itself does not open with the conversation key.
    const underCek = await sealAiMessage(key, CTX, place, { role: 'user', text: 'x' });
    await expect(openAiMessage(base, CTX, place, underCek)).rejects.toThrow();
  });

  it('refuses a negative or fractional generation', async () => {
    await expect(deriveAiConversationKey(cek(), { ...CTX, cekGeneration: -1 })).rejects.toThrow(
      RangeError
    );
  });
});

describe('the scoped keys a sealed request carries', () => {
  it('round-trips through the sealed payload and refuses a malformed bundle', async () => {
    const tailKey = await deriveRunTailScopeKey(cek(), 'org-1', 'run:r1');
    const convKey = await deriveAiConversationKey(cek(), CTX);
    const resultKey = await deriveRunResultScopeKey(cek(), 'org-1', 'run:r1');
    const keys = {
      v: 1 as const,
      tail: runTailKeyGrant('run:r1', tailKey),
      result: runResultKeyGrant('run:r1', resultKey, 4),
      conversation: conversationKeyGrant(CTX, convKey),
    };
    const parsed = parseSealedRequestPayload(
      encodeJson({ method: 'POST', path: '/v1/command', keys })
    );
    expect(parsed.keys).toEqual(keys);
    expect(Array.from(fromBase64(parsed.keys?.tail?.key ?? ''))).toEqual(Array.from(tailKey));
    expect(Array.from(fromBase64(parsed.keys?.result?.key ?? ''))).toEqual(Array.from(resultKey));
    expect(parsed.keys?.result?.cekGeneration).toBe(4);
    expect(() =>
      parseRequestKeys({ v: 1, result: { scope: 'run:r1', key: keys.result.key } })
    ).toThrow(RequestKeysError);
    expect(() => parseRequestKeys({ v: 1, result: { scope: 'run:r1', key: 'AAAA' } })).toThrow(
      RequestKeysError
    );
    expect(() => parseRequestKeys({ v: 1, result: { key: keys.result.key } })).toThrow(
      RequestKeysError
    );

    expect(() => parseRequestKeys({ v: 2 })).toThrow(RequestKeysError);
    expect(() => parseRequestKeys({ v: 1, tail: { scope: 'run:r1', key: 'AAAA' } })).toThrow(
      RequestKeysError
    );
    expect(() =>
      parseRequestKeys({
        v: 1,
        conversation: { ...keys.conversation, cekGeneration: 1.5 },
      })
    ).toThrow(RequestKeysError);
    expect(() =>
      parseSealedRequestPayload(
        encodeJson({ method: 'POST', path: '/v1/command', keys: { v: 1, tail: 'x' } })
      )
    ).toThrow(/malformed/);
  });
});

describe('unattended window cards', () => {
  it('a card sealed under the window key names its window and opens with the key the CEK derives', async () => {
    const key = cek();
    const cardKey = await deriveUnattendedCardKey(key, { orgId: 'org-1', windowId: 'win-7' });
    const place = { messageId: 'held-1', parentId: 'm0', seq: 3 };
    const sealed = await sealUnattendedCard(cardKey, 'win-7', CTX, place, {
      role: 'assistant',
      text: 'held',
    });
    // Still a sealed value the account takes: plain base64.
    expect(sealed).toMatch(/^[A-Za-z0-9+/]+=*$/);
    const card = unattendedCardOf(sealed);
    expect(card?.windowId).toBe('win-7');
    const derived = await deriveUnattendedCardKey(key, { orgId: 'org-1', windowId: 'win-7' });
    expect(await openAiMessage(derived, CTX, place, card?.inner ?? '')).toEqual({
      role: 'assistant',
      text: 'held',
    });
    // Another window's key opens nothing, and an ordinary message is no card.
    const other = await deriveUnattendedCardKey(key, { orgId: 'org-1', windowId: 'win-8' });
    await expect(openAiMessage(other, CTX, place, card?.inner ?? '')).rejects.toThrow();
    const conv = await deriveAiConversationKey(key, CTX);
    expect(
      unattendedCardOf(await sealAiMessage(conv, CTX, place, { role: 'user', text: 'x' }))
    ).toBeNull();
  });

  it('derives the same card and subject keys from the raw CEK and from a session key with companions', async () => {
    const raw = cek();
    const session = await importNonExtractableCek(raw.slice());
    const scope = { orgId: 'org-1', windowId: 'win-7' };
    expect(Array.from(await deriveUnattendedCardKey(session, scope))).toEqual(
      Array.from(await deriveUnattendedCardKey(raw, scope))
    );
    const bytes = await deriveSubjectKeyBytes(session, 'org-1');
    const fromBytes = await importSubjectKey(bytes);
    const direct = await deriveSubjectKey(raw, 'org-1');
    const finding = { subject: 'repo mail' };
    expect(await subjectHash(fromBytes, finding)).toBe(await subjectHash(direct, finding));
  });
});
