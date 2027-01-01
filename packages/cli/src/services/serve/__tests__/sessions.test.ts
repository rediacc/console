/**
 * Session store: the channel grant is bound to the principal who opened the session.
 *
 * SEC-3. The grant endpoint authenticates the caller but the STORE is where
 * ownership is enforced, so that a future caller cannot forget the check and
 * quietly reopen the hole. The crypto here is real X25519, because a grant that
 * only works against a mock proves nothing about the boundary.
 */

import type { CekHandoffBlob } from '@rediacc/shared/config-crypto';
import { describe, expect, it } from 'vitest';
import { serveCrypto } from '../crypto.js';
import {
  type OpenedSession,
  SessionError,
  type SessionPrincipal,
  SessionStore,
} from '../sessions.js';
import { sealToOfferWithChannel } from './grant-fixture.js';

const ALICE: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-alice',
  userEmail: 'alice@example.com',
  orgRole: 'owner',
};

// A different real user in the SAME org: same tenant, different person.
const BOB: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-bob',
  userEmail: 'bob@example.com',
  orgRole: 'owner',
};

/** Seal a v3 channel grant to a session's signed offer, exactly as a client would. */
async function sealCekTo(opened: OpenedSession): Promise<{ blob: CekHandoffBlob }> {
  return { blob: (await sealToOfferWithChannel(opened.offer)).blob };
}

function openFor(store: SessionStore, principal: SessionPrincipal) {
  return store.open(principal, serveCrypto.generateEphemeralKeyPair, serveCrypto.exportPublicKey);
}

describe('SessionStore grant ownership (SEC-3)', () => {
  it('accepts a grant from the principal who opened the session, and seals it', async () => {
    const store = new SessionStore();
    const opened = await openFor(store, ALICE);
    const { sessionId } = opened;
    const { blob } = await sealCekTo(opened);

    await store.grantCek(sessionId, blob, ALICE);

    expect(store.isSealed(sessionId)).toBe(true);
    expect(store.channelFor(sessionId, ALICE)).toBeDefined();
  });

  it('refuses a grant from a DIFFERENT principal, even with a valid token', async () => {
    const store = new SessionStore();
    // Alice opens; her public key is what a grant must seal to.
    const opened = await openFor(store, ALICE);
    const { sessionId } = opened;
    const { blob } = await sealCekTo(opened);

    // Bob, a real user in the same org, tries to complete Alice's grant.
    await expect(store.grantCek(sessionId, blob, BOB)).rejects.toBeInstanceOf(SessionError);

    // Alice's session is left ungranted: a rejected grant does not partially apply, and her later commands cannot run on a channel Bob supplied.
    expect(store.isSealed(sessionId)).toBe(false);
    expect(store.channelFor(sessionId, ALICE)).toBeUndefined();
  });

  it('does not reveal whether the session exists when the grant is not the owner', async () => {
    const store = new SessionStore();
    const opened = await openFor(store, ALICE);
    const { sessionId } = opened;
    const { blob } = await sealCekTo(opened);

    // A wrong-owner grant and a grant to a made-up id must fail the SAME way, so an attacker cannot enumerate live session ids by the error text.
    let ownerMismatch: unknown;
    let unknownId: unknown;
    await store.grantCek(sessionId, blob, BOB).catch((e: unknown) => {
      ownerMismatch = e;
    });
    await store.grantCek('11111111-1111-1111-1111-111111111111', blob, BOB).catch((e: unknown) => {
      unknownId = e;
    });

    expect((ownerMismatch as Error).message).toBe((unknownId as Error).message);
  });

  it('still refuses a second grant to a session that already has its key', async () => {
    const store = new SessionStore();
    const opened = await openFor(store, ALICE);
    const { sessionId } = opened;
    const first = await sealCekTo(opened);
    await store.grantCek(sessionId, first.blob, ALICE);

    const second = await sealCekTo(opened);
    await expect(store.grantCek(sessionId, second.blob, ALICE)).rejects.toThrow(
      /already received its key/i
    );
  });
});

describe('SessionStore.sessionForExec (the X-Config-Session selection rule)', () => {
  /** Open a session for a principal and complete a real grant on it. */
  async function openAndGrant(store: SessionStore, principal: SessionPrincipal): Promise<string> {
    const opened = await openFor(store, principal);
    const { sessionId } = opened;
    const { blob } = await sealCekTo(opened);
    await store.grantCek(sessionId, blob, principal);
    return sessionId;
  }

  it('serves the NAMED session, each of two live ones', async () => {
    // Alice grants through two live sessions (say, a browser and a CLI); a request that names one gets that one.
    const store = new SessionStore();
    const first = await openAndGrant(store, ALICE);
    const second = await openAndGrant(store, ALICE);

    expect(store.sessionForExec(ALICE, first)).toBe(first);
    expect(store.sessionForExec(ALICE, second)).toBe(second);
  });

  it('refuses a named session that belongs to someone else, indistinguishably', async () => {
    const store = new SessionStore();
    const alices = await openAndGrant(store, ALICE);

    // Bob naming Alice's session and Bob naming a nonexistent one must fail the same way, so the header cannot be used to probe which ids are live.
    let wrongOwner: unknown;
    let unknownId: unknown;
    try {
      store.sessionForExec(BOB, alices);
    } catch (e) {
      wrongOwner = e;
    }
    try {
      store.sessionForExec(BOB, '22222222-2222-2222-2222-222222222222');
    } catch (e) {
      unknownId = e;
    }

    expect(wrongOwner).toBeInstanceOf(SessionError);
    expect(unknownId).toBeInstanceOf(SessionError);
    expect((wrongOwner as Error).message).toBe((unknownId as Error).message);
  });

  it('throws for a named session that never existed', () => {
    const store = new SessionStore();
    expect(() => store.sessionForExec(ALICE, 'no-such-session')).toThrow(SessionError);
  });
});

describe('SessionStore lifetime: absolute cap and offer window', () => {
  it('drops a session at the absolute cap even while it stays busy', async () => {
    let clock = 1_000_000;
    const store = new SessionStore({ now: () => clock, maxAgeMs: 8 * 60 * 60 * 1000 });
    const opened = await openFor(store, ALICE);
    const { blob } = await sealCekTo(opened);
    await store.grantCek(opened.sessionId, blob, ALICE);

    // Used every 20 minutes, so the 30-minute idle TTL never fires.
    for (let i = 0; i < 23; i++) {
      clock += 20 * 60 * 1000;
      expect(store.sessionForExec(ALICE, opened.sessionId)).toBe(opened.sessionId);
    }
    // 8 hours and a minute after the open.
    clock += 21 * 60 * 1000;
    expect(() => store.sessionForExec(ALICE, opened.sessionId)).toThrow(/unknown or expired/i);
  });

  it('drops a session whose offer window closed with no grant, and keeps a granted one', async () => {
    let clock = 1_000_000;
    const store = new SessionStore({ now: () => clock });
    const keyless = await openFor(store, ALICE);
    const granted = await openFor(store, ALICE);
    await store.grantCek(granted.sessionId, (await sealCekTo(granted)).blob, ALICE);

    clock += 6 * 60 * 1000;
    const late = await sealCekTo(keyless);
    await expect(store.grantCek(keyless.sessionId, late.blob, ALICE)).rejects.toThrow(
      /unknown or expired/i
    );
    expect(store.isSealed(granted.sessionId)).toBe(true);
  });

  it('signs every offer over the key it hands out, for the opener org and the dev target', async () => {
    const store = new SessionStore();
    const opened = await openFor(store, ALICE);
    const claims = JSON.parse(opened.offer.payload) as Record<string, unknown>;
    expect(claims).toMatchObject({
      v: 1,
      ephemeralPub: opened.publicKey,
      sessionId: opened.sessionId,
      orgId: ALICE.orgId,
      target: 'dev',
      // A client leaves the record of deleted repositories out of a chat on this word alone (chat-archive.ts).
      refusesWithoutArchive: true,
    });
    expect(opened.offer.keyId).toBe('dev-1');
  });
});
