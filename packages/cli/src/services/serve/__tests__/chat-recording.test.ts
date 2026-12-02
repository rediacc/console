/**
 * The production wiring that records an AI chat turn (server.ts chatRecording), against a real
 * SessionStore (PLAN-config-unlock-security Design E4).
 *
 * A turn on a sealed session is sealed under the conversation key the client sealed beside the
 * request, at the generation that key was cut at, and only when the key names exactly this
 * conversation and owner; the session itself holds no key. A v2 session (the unattended window's,
 * which still holds the CEK) derives the same conversation key from its CEK at the generation its
 * store named. A turn with neither is refused with the reason.
 */

import {
  conversationKeyGrant,
  deriveAiConversationKey,
  exportAesKey,
  generateCek,
} from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { describe, expect, it, vi } from 'vitest';
import { sealToOffer } from './grant-fixture.js';

vi.mock('../config-writeback.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../config-writeback.js')>()),
  // The generation the store wrapped a config under; a test config carries it as a field.
  cekGenerationOf: (config: RdcConfig) => (config as unknown as { gen?: number }).gen,
}));

import { outputService } from '../../core/output.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { setSealedContext } from '../sealed-channel.js';
import { chatRecording } from '../server.js';
import { type SessionPrincipal, SessionStore } from '../sessions.js';

const ALICE: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-alice',
  userEmail: 'alice@example.com',
  orgRole: 'owner',
};

async function v2Session(store: SessionStore) {
  const { sessionId, offer } = await store.open(
    ALICE,
    serveCrypto.generateEphemeralKeyPair,
    serveCrypto.exportPublicKey
  );
  const rawCek = await exportAesKey(await generateCek());
  await store.grantCek(sessionId, await sealToOffer(rawCek, offer), ALICE);
  return { sessionId, rawCek };
}

function recording(store: SessionStore) {
  const deps = { sessions: store } as unknown as ServeDeps;
  return chatRecording(deps, {
    record: () => Promise.resolve('recorded' as never),
    pendingConversations: () => 0,
    usage: () => Promise.resolve(true),
  });
}

const withGeneration = (gen?: number) => ({ gen }) as unknown as RdcConfig;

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
    const answer = recording(new SessionStore()).keyOf(
      turn(withGeneration(undefined), { request })
    );
    expect(typeof answer).toBe('object');
    if (typeof answer === 'string') return;
    expect(answer.cekGeneration).toBe(4);
    expect(Array.from((await answer.key()) ?? [])).toEqual(Array.from(key));
  });

  it('control: a carried key for another owner is no key at all', async () => {
    const { request } = await sealedTurnRequest({ userId: 'someone-else', cekGeneration: 4 });
    const answer = recording(new SessionStore()).keyOf(
      turn(withGeneration(undefined), { request })
    );
    if (typeof answer === 'string') throw new Error(answer);
    await expect(answer.key()).resolves.toBeUndefined();
  });

  it('a v2 session derives the conversation key from its CEK, never handing the CEK out', async () => {
    const store = new SessionStore();
    const { rawCek } = await v2Session(store);
    const answer = recording(store).keyOf(turn(withGeneration(3)));
    if (typeof answer === 'string') throw new Error(answer);
    expect(answer.cekGeneration).toBe(3);
    const key = (await answer.key()) ?? new Uint8Array();
    expect(Array.from(key)).not.toEqual(Array.from(rawCek));
    const expected = await deriveAiConversationKey(rawCek, {
      orgId: ALICE.orgId,
      userId: ALICE.userId,
      conversationId: 'conv-1',
      cekGeneration: 3,
    });
    expect(Array.from(key)).toEqual(Array.from(expected));
  });

  it('refuses a turn with no conversation key and no CEK generation, naming why (the daemon case)', async () => {
    const store = new SessionStore();
    await v2Session(store);
    expect(recording(store).keyOf(turn(withGeneration(undefined)))).toMatch(
      /no conversation key and the config store named no CEK generation/
    );
  });

  it('control: a principal with no granted session gets no key bytes, and no throw', async () => {
    const store = new SessionStore();
    await v2Session(store);
    const stranger = { ...ALICE, userId: 'user-bob' };
    const answer = recording(store).keyOf(turn(withGeneration(1), { principal: stranger }));
    if (typeof answer === 'string') throw new Error(answer);
    await expect(answer.key()).resolves.toBeUndefined();
  });

  it('warns through the output service when a turn is not recorded', () => {
    const warn = vi.spyOn(outputService, 'warn').mockImplementation(() => undefined);
    try {
      recording(new SessionStore()).onUnrecorded?.('no key', 'conv-1');
      expect(warn).toHaveBeenCalledWith('AI conversation conv-1 is not recorded: no key');
    } finally {
      warn.mockRestore();
    }
  });
});
