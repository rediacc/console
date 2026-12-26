/**
 * PLAN-config-modes D1: the executor never holds a CEK. A v2 grant, which sealed the whole CEK to
 * the executor, is refused unopened with EXECUTOR_GRANT_V2_RETIRED and leaves the session
 * ungranted; a v3 channel grant still opens the sealed channel; and the container tier, holding no
 * key, refuses a config read on a sealed session that carries no slice. Real X25519 throughout.
 */

import { exportAesKey, generateCek } from '@rediacc/shared/config-crypto';
import { describe, expect, it, vi } from 'vitest';
import { createContainerConfigLoader } from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import {
  GrantRefusedError,
  NO_SESSION_MESSAGE,
  SessionError,
  type SessionPrincipal,
  SessionStore,
  SliceRequiredError,
} from '../sessions.js';
import { sealToOffer, sealToOfferWithChannel } from './grant-fixture.js';

const ALICE: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-alice',
  userEmail: 'alice@example.com',
  orgRole: 'owner',
};

function openFor(store: SessionStore) {
  return store.open(ALICE, serveCrypto.generateEphemeralKeyPair, serveCrypto.exportPublicKey);
}

describe('the retired v2 executor grant', () => {
  it('refuses a v2 blob carrying the CEK with EXECUTOR_GRANT_V2_RETIRED, leaving the session ungranted', async () => {
    const store = new SessionStore();
    const opened = await openFor(store);
    const v2 = await sealToOffer(await exportAesKey(await generateCek()), opened.offer);
    expect(v2.v).toBe(2);

    const refusal = await store.grantCek(opened.sessionId, v2, ALICE).catch((e: unknown) => e);
    expect(refusal).toBeInstanceOf(GrantRefusedError);
    expect((refusal as GrantRefusedError).code).toBe('EXECUTOR_GRANT_V2_RETIRED');

    expect(store.isSealed(opened.sessionId)).toBe(false);
    expect(store.channelFor(opened.sessionId, ALICE)).toBeUndefined();
  });

  it('still accepts a v3 channel grant on the session the v2 blob was refused on', async () => {
    const store = new SessionStore();
    const opened = await openFor(store);
    const v2 = await sealToOffer(await exportAesKey(await generateCek()), opened.offer);
    await expect(store.grantCek(opened.sessionId, v2, ALICE)).rejects.toBeInstanceOf(
      GrantRefusedError
    );

    const { blob } = await sealToOfferWithChannel(opened.offer);
    expect(blob.v).toBe(3);
    await store.grantCek(opened.sessionId, blob, ALICE);

    expect(store.isSealed(opened.sessionId)).toBe(true);
    expect(store.channelFor(opened.sessionId, ALICE)).toBeDefined();
  });

  it('exposes no CEK accessor on the session store: the grant is its only CEK-named member', () => {
    const members = Object.getOwnPropertyNames(SessionStore.prototype);
    expect(members.filter((name) => /cek/i.test(name))).toEqual(['grantCek']);
  });
});

describe('the container tier on a sealed session', () => {
  function loaderOver(sessions: SessionStore) {
    const fetchImpl = vi.fn(() => Promise.reject(new Error('no account call expected')));
    const load = createContainerConfigLoader({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_executor',
      sessions,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    return { load, fetchImpl };
  }

  it('raises SliceRequiredError for a config read on a sealed session without a slice', async () => {
    const sessions = new SessionStore();
    const opened = await openFor(sessions);
    await sessions.grantCek(
      opened.sessionId,
      (await sealToOfferWithChannel(opened.offer)).blob,
      ALICE
    );
    const { load, fetchImpl } = loaderOver(sessions);

    await expect(load(ALICE, opened.sessionId)).rejects.toBeInstanceOf(SliceRequiredError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('control: a request naming no session is refused by name, never handed a sealed one', async () => {
    const sessions = new SessionStore();
    const opened = await openFor(sessions);
    await sessions.grantCek(
      opened.sessionId,
      (await sealToOfferWithChannel(opened.offer)).blob,
      ALICE
    );
    const { load } = loaderOver(sessions);

    const refusal = await load(ALICE).catch((e: unknown) => e);
    expect(refusal).toBeInstanceOf(SessionError);
    expect(refusal).not.toBeInstanceOf(SliceRequiredError);
    expect((refusal as Error).message).toBe(NO_SESSION_MESSAGE);
  });
});
