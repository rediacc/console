/**
 * C2: a session records the org that opened it. grantCek and sessionForExec refuse
 * a principal of another org with the indistinguishable EXECUTOR_SESSION_UNKNOWN
 * code, and the self-check tolerates an issued token with no creator. Real
 * X25519; only the account server is a fake.
 */

import { describe, expect, it, vi } from 'vitest';
import { AuthVerifier } from '../auth.js';
import { serveCrypto } from '../crypto.js';
import {
  SESSION_UNKNOWN_CODE,
  SessionError,
  type SessionPrincipal,
  SessionStore,
} from '../sessions.js';
import { sealToOfferWithChannel } from './grant-fixture.js';

const principal = (orgId: string, userId: string): SessionPrincipal => ({
  orgId,
  teamId: null,
  userId,
  userEmail: `${userId}@example.com`,
  orgRole: 'owner',
});

const ALICE_A = principal('org-a', 'user-alice');
const ALICE_B = principal('org-b', 'user-alice');

async function openSession(store: SessionStore, who: SessionPrincipal) {
  const { sessionId, offer } = await store.open(
    who,
    serveCrypto.generateEphemeralKeyPair,
    serveCrypto.exportPublicKey
  );
  const { blob } = await sealToOfferWithChannel(offer);
  return { sessionId, blob };
}

async function expectUnknown(run: () => unknown): Promise<void> {
  let caught: unknown;
  try {
    await run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(SessionError);
  expect((caught as SessionError).code).toBe(SESSION_UNKNOWN_CODE);
  expect((caught as SessionError).message).toBe('Unknown or expired session. Open a new one.');
}

describe('session org binding', () => {
  it('refuses grantCek from the same user id in another org as an unknown session', async () => {
    const store = new SessionStore();
    const { sessionId, blob } = await openSession(store, ALICE_A);

    await expectUnknown(() => store.grantCek(sessionId, blob, ALICE_B));
    expect(store.isSealed(sessionId)).toBe(false);

    // The opener in the right org still completes the grant.
    await store.grantCek(sessionId, blob, ALICE_A);
    expect(store.isSealed(sessionId)).toBe(true);
  });

  it('refuses sessionForExec for a named session across orgs', async () => {
    const store = new SessionStore();
    const { sessionId, blob } = await openSession(store, ALICE_A);
    await store.grantCek(sessionId, blob, ALICE_A);

    await expectUnknown(() => store.sessionForExec(ALICE_B, sessionId));
    expect(store.sessionForExec(ALICE_A, sessionId)).toBe(sessionId);
  });

  it('keeps a user with live sessions in two orgs independently reachable', async () => {
    const store = new SessionStore();
    const a = await openSession(store, ALICE_A);
    await store.grantCek(a.sessionId, a.blob, ALICE_A);
    const b = await openSession(store, ALICE_B);
    await store.grantCek(b.sessionId, b.blob, ALICE_B);

    expect(store.sessionForExec(ALICE_A, a.sessionId)).toBe(a.sessionId);
    expect(store.sessionForExec(ALICE_B, b.sessionId)).toBe(b.sessionId);

    // Closing one org's session leaves the other's intact.
    store.close(a.sessionId);
    await expectUnknown(() => store.sessionForExec(ALICE_A, a.sessionId));
    expect(store.sessionForExec(ALICE_B, b.sessionId)).toBe(b.sessionId);
  });

  it('answers the same for a foreign-org session and for one that never existed', async () => {
    const store = new SessionStore();
    const { sessionId } = await openSession(store, ALICE_A);

    const message = (run: () => unknown) => {
      try {
        run();
      } catch (error) {
        return error as SessionError;
      }
      throw new Error('expected a refusal');
    };
    const foreign = message(() => store.sessionForExec(ALICE_B, sessionId));
    const missing = message(() => store.sessionForExec(ALICE_B, 'no-such-session'));
    expect(foreign.message).toBe(missing.message);
    expect(foreign.code).toBe(missing.code);
  });
});

describe('capability self-check', () => {
  it('tolerates an issued token with no creator', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(
        Response.json({
          active: true,
          scopes: ['proxy:exec', 'audit:write'],
          orgId: 'org-a',
          teamId: null,
          createdByUserId: null,
          userEmail: null,
          orgRole: null,
        })
      )
    );
    const auth = new AuthVerifier({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_issued',
      pinnedOrgId: 'org-a',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(await auth.canWriteAudit()).toEqual({ ok: true });
  });
});
