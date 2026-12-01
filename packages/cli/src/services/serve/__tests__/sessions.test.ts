/**
 * Session store: the CEK grant is bound to the principal who opened the session.
 *
 * SEC-3. The grant endpoint authenticates the caller but the STORE is where
 * ownership is enforced, so that a future caller cannot forget the check and
 * quietly reopen the hole. The crypto here is real X25519, because a grant that
 * only works against a mock proves nothing about the boundary.
 */

import { type CekHandoffBlob, exportAesKey, generateCek } from '@rediacc/shared/config-crypto';
import { describe, expect, it } from 'vitest';
import { serveCrypto } from '../crypto.js';
import {
  type OpenedSession,
  SessionError,
  type SessionPrincipal,
  SessionStore,
} from '../sessions.js';
import { sealToOffer } from './grant-fixture.js';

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

/** Seal a fresh CEK to a session's signed offer, exactly as a client would. */
async function sealCekTo(opened: OpenedSession): Promise<{
  blob: CekHandoffBlob;
  rawCek: Uint8Array;
}> {
  const cek = await generateCek();
  const rawCek = await exportAesKey(cek);
  return { blob: await sealToOffer(rawCek, opened.offer), rawCek };
}

function openFor(store: SessionStore, principal: SessionPrincipal) {
  return store.open(principal, serveCrypto.generateEphemeralKeyPair, serveCrypto.exportPublicKey);
}

describe('SessionStore CEK grant ownership (SEC-3)', () => {
  it('accepts a grant from the principal who opened the session', async () => {
    const store = new SessionStore();
    const opened = await openFor(store, ALICE);
    const { sessionId } = opened;
    const { blob, rawCek } = await sealCekTo(opened);

    await store.grantCek(sessionId, blob, ALICE);

    const held = await exportAesKey(store.requireCek(sessionId));
    expect(Buffer.from(held)).toEqual(Buffer.from(rawCek));
  });

  it('refuses a grant from a DIFFERENT principal, even with a valid token', async () => {
    const store = new SessionStore();
    // Alice opens; her public key is what a grant must seal to.
    const opened = await openFor(store, ALICE);
    const { sessionId } = opened;
    const { blob } = await sealCekTo(opened);

    // Bob, a real user in the same org, tries to complete Alice's grant.
    await expect(store.grantCek(sessionId, blob, BOB)).rejects.toBeInstanceOf(SessionError);

    // Alice's session is left with no key: a rejected grant does not partially apply, and her later commands cannot run against a key Bob supplied.
    expect(() => store.requireCek(sessionId)).toThrow(/no config key yet/i);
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

  it('falls back to the principal-indexed session when no session is named', async () => {
    const store = new SessionStore();
    const granted = await openAndGrant(store, ALICE);

    expect(store.sessionForExec(ALICE)).toBe(granted);
    expect(store.sessionForExec(BOB)).toBeUndefined();
  });

  it('honours the NAMED session over the latest-grant index', async () => {
    // Alice grants through two live sessions (say, a browser and a CLI). The index points at the newest, but a request that names the older one must get the older one, the client chose it.
    const store = new SessionStore();
    const first = await openAndGrant(store, ALICE);
    const second = await openAndGrant(store, ALICE);

    expect(store.sessionFor(ALICE)).toBe(second);
    expect(store.sessionForExec(ALICE, first)).toBe(first);
  });

  it('a tie on grantedAt goes to the later grant (reviews af915fdb.1, f4efd5b3.1)', async () => {
    const store = new SessionStore({ now: () => 5_000_000 });
    const first = await openAndGrant(store, ALICE);
    const second = await openAndGrant(store, ALICE);

    expect(store.sessionFor(ALICE)).toBe(second);
    expect(store.sessionFor(ALICE)).not.toBe(first);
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
      expect(store.requireCek(opened.sessionId)).toBeDefined();
    }
    // 8 hours and a minute after the open.
    clock += 21 * 60 * 1000;
    expect(() => store.requireCek(opened.sessionId)).toThrow(/unknown or expired/i);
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
    expect(store.requireCek(granted.sessionId)).toBeDefined();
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
    });
    expect(opened.offer.keyId).toBe('dev-1');
  });
});
