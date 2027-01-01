/**
 * The production wiring that records an AI chat turn (chat-recording.ts), against a real
 * SessionStore (PLAN-config-unlock-security Design E4).
 *
 * A turn on a sealed session is sealed under the conversation key the client sealed beside the
 * request, at the generation that key was cut at, and only when the key names exactly this
 * conversation and owner; the session itself holds no key, and nothing derives one from a CEK
 * (PLAN-config-modes D1). A turn that carries no key is refused with the reason.
 */

import {
  conversationKeyGrant,
  deriveAiConversationKey,
  exportAesKey,
  generateCek,
} from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { describe, expect, it, vi } from 'vitest';
import { outputService } from '../../core/output.js';
import { chatRecording } from '../chat-recording.js';
import { setSealedContext } from '../sealed-channel.js';
import { type SessionPrincipal } from '../sessions.js';

const ALICE: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-alice',
  userEmail: 'alice@example.com',
  orgRole: 'owner',
};

function recording() {
  return chatRecording({
    record: () => Promise.resolve('recorded' as never),
    pendingConversations: () => 0,
    usage: () => Promise.resolve(true),
  });
}

const CONFIG = {} as unknown as RdcConfig;

function turn(
  config: RdcConfig,
  extra: { request?: Request; principal?: SessionPrincipal; ownerUserId?: string } = {}
) {
  return {
    principal: extra.principal ?? ALICE,
    config,
    configSessionId: undefined,
    request: extra.request,
    conversationId: 'conv-1',
    ownerUserId: extra.ownerUserId,
  };
}

/** A request whose sealed context carries a conversation key grant for `scope`. */
async function sealedTurnRequest(scope: { userId: string; cekGeneration: number }) {
  const cek = await exportAesKey(await generateCek());
  const full = { orgId: ALICE.orgId, conversationId: 'conv-1', ...scope };
  const key = await deriveAiConversationKey(cek, full);
  const request = new Request('http://executor/v1/ai/chat', { method: 'POST' });
  setSealedContext(request, {
    sessionId: 's-1',
    n: 1,
    keys: { v: 1, conversation: conversationKeyGrant(full, key) },
  });
  return { request, key };
}

describe('chatRecording (the chat route production wiring)', () => {
  it('seals a sealed turn under the conversation key it carries, at its generation', async () => {
    const { request, key } = await sealedTurnRequest({ userId: ALICE.userId, cekGeneration: 4 });
    const answer = recording().keyOf(turn(CONFIG, { request }));
    expect(typeof answer).toBe('object');
    if (typeof answer === 'string') return;
    expect(answer.cekGeneration).toBe(4);
    expect(Array.from((await answer.key()) ?? [])).toEqual(Array.from(key));
  });

  it('control: a carried key for another owner is no key at all', async () => {
    const { request } = await sealedTurnRequest({ userId: 'someone-else', cekGeneration: 4 });
    const answer = recording().keyOf(turn(CONFIG, { request }));
    if (typeof answer === 'string') throw new Error(answer);
    await expect(answer.key()).resolves.toBeUndefined();
  });

  it('refuses a turn that carries no conversation key, naming why (the daemon case)', () => {
    expect(recording().keyOf(turn(CONFIG))).toBe(
      'the turn carries no conversation key, so its messages cannot be sealed'
    );
  });

  it('control: a request whose sealed context carries no keys is refused the same way', () => {
    const request = new Request('http://executor/v1/ai/chat', { method: 'POST' });
    setSealedContext(request, { sessionId: 's-1', n: 1 });
    expect(recording().keyOf(turn(CONFIG, { request }))).toMatch(/carries no conversation key/);
  });

  it('warns through the output service when a turn is not recorded', () => {
    const warn = vi.spyOn(outputService, 'warn').mockImplementation(() => undefined);
    try {
      recording().onUnrecorded?.('no key', 'conv-1');
      expect(warn).toHaveBeenCalledWith('AI conversation conv-1 is not recorded: no key');
    } finally {
      warn.mockRestore();
    }
  });
});
