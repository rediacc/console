/**
 * `GET /v1/identity/encryption-key` (PLAN-config-unlock-security Design E6): the executor answers its encryption key
 * signed by its identity, a statement the approving browser verifies before it seals an unattended slice to the key.
 * The dev identity's statement verifies for a local host and is the key a window slice opens with; it fails for any
 * other target, and an unauthenticated caller is refused.
 */

import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import {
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
    await expect(
      verifyExecutorEncryptionKey(statement, {
        target: 'eu',
        host: 'eu.rediacc.cloud',
        now: Date.now(),
      })
    ).rejects.toThrow();
  });

  it('refuses a caller with no token', async () => {
    const res = await app()();
    expect(res.status).toBe(401);
  });
});
