/**
 * `GET /v1/identity/encryption-key` (PLAN-config-unlock-security Design E6): the executor answers its encryption key
 * signed by its identity, a statement the approving browser verifies before it seals an unattended slice to the key.
 * The dev identity's statement verifies for a local host and is the key a window slice opens with; it fails for any
 * other target, and an unauthenticated caller is refused.
 */

import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import { WK_ACCOUNT_DEFAULT_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import {
  EXECUTOR_CERT_HEADER,
  encodeExecutorCertHeader,
  executorTargetForHost,
  type SignedSessionOffer,
  verifyExecutorEncryptionKey,
} from '@rediacc/shared/config-crypto';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { ServeDeps } from '../deps.js';
import { registerSessionRoutes } from '../session-routes.js';
import { devExecutorIdentity, type SessionPrincipal } from '../sessions.js';

const ALICE: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-alice',
  userEmail: 'alice@example.com',
  orgRole: 'owner',
};

function app() {
  const hono = new Hono();
  const deps = {
    auth: {
      verify: (token: string) =>
        token === 'alice' ? Promise.resolve(ALICE) : Promise.reject(new Error('unknown')),
    },
    identity: devExecutorIdentity,
  } as unknown as ServeDeps;
  registerSessionRoutes(hono, deps);
  return (token?: string) =>
    hono.request(PROXY_ROUTES.identityEncryptionKey, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
}

describe('GET /v1/identity/encryption-key', () => {
  it('answers a statement that verifies for the dev target and names the key slices open with', async () => {
    const res = await app()('alice');
    expect(res.status).toBe(200);
    const { statement } = (await res.json()) as { statement: SignedSessionOffer };
    const host = 'localhost';
    const verified = await verifyExecutorEncryptionKey(statement, {
      target: executorTargetForHost(host),
      host,
      now: Date.now(),
    });
    expect(verified.target).toBe('dev');
    expect(verified.encryptionKeySpki).toBe(
      (await devExecutorIdentity()).encryptionKey.publicKeySpki
    );
  });

  it('answers a statement that fails for another target', async () => {
    const { statement } = (await (await app()('alice')).json()) as {
      statement: SignedSessionOffer;
    };
    // The refusal is the target check itself, not an unrelated malformed or expired statement.
    await expect(
      verifyExecutorEncryptionKey(statement, {
        target: 'eu',
        host: new URL(WK_ACCOUNT_DEFAULT_ORIGIN).host,
        now: Date.now(),
      })
    ).rejects.toMatchObject({ code: expect.stringMatching(/^EXECUTOR_IDENTITY_/) });
  });

  it('hands the regional certificate in the request header to the identity that signs, and none when the header is absent or malformed', async () => {
    const real = await devExecutorIdentity();
    const seen: unknown[] = [];
    const hono = new Hono();
    registerSessionRoutes(hono, {
      auth: { verify: () => Promise.resolve(ALICE) },
      identity: () =>
        Promise.resolve({
          ...real,
          signPayload: (domain: string, payload: string, cert?: { certificate?: unknown }) => {
            seen.push(cert?.certificate);
            return real.signPayload(domain, payload, cert as never);
          },
        }),
    } as unknown as ServeDeps);
    const cert = { payload: 'p', rootKeyId: 'root-1', signature: 'sig' };
    const get = (header?: string) =>
      hono.request(PROXY_ROUTES.identityEncryptionKey, {
        headers: {
          authorization: 'Bearer alice',
          ...(header ? { [EXECUTOR_CERT_HEADER]: header } : {}),
        },
      });
    expect((await get(encodeExecutorCertHeader(cert))).status).toBe(200);
    expect((await get()).status).toBe(200);
    expect((await get('not a certificate')).status).toBe(200);
    expect(seen).toEqual([cert, undefined, undefined]);
  });

  it('the session route hands the same header to the session open', async () => {
    const opened: unknown[] = [];
    const hono = new Hono();
    registerSessionRoutes(hono, {
      auth: { verify: () => Promise.resolve(ALICE) },
      crypto: { generateEphemeralKeyPair: () => undefined, exportPublicKey: () => undefined },
      sessions: {
        open: (_principal: unknown, _gen: unknown, _export: unknown, certificate: unknown) => {
          opened.push(certificate);
          return Promise.resolve({ sessionId: 's1', offer: {} });
        },
      },
    } as unknown as ServeDeps);
    const cert = { payload: 'p', rootKeyId: 'root-1', signature: 'sig' };
    const post = (header?: string) =>
      hono.request(PROXY_ROUTES.session, {
        method: 'POST',
        headers: {
          authorization: 'Bearer alice',
          ...(header ? { [EXECUTOR_CERT_HEADER]: header } : {}),
        },
      });
    expect((await post(encodeExecutorCertHeader(cert))).status).toBe(200);
    expect((await post()).status).toBe(200);
    expect(opened).toEqual([cert, undefined]);
  });

  it('refuses a caller with no token', async () => {
    const res = await app()();
    expect(res.status).toBe(401);
  });
});
