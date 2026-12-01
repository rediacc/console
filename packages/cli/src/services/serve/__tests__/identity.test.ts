/**
 * The identity `rdc serve` signs session offers with: a deployed target refuses every open without
 * its pinned key, with a coded error naming the secret; the dev target signs with the public dev key.
 */
import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { serveCrypto } from '../crypto.js';
import { statusFor } from '../error-status.js';
import { identityKeySecretName, serveExecutorIdentity } from '../identity.js';
import { type SessionPrincipal, SessionStore } from '../sessions.js';

const ALICE: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-alice',
  userEmail: 'alice@example.com',
  orgRole: 'owner',
};

function storeFor(env: NodeJS.ProcessEnv, container = false): SessionStore {
  return new SessionStore({ identity: serveExecutorIdentity(env, { container }) });
}

function openWith(env: NodeJS.ProcessEnv, container = false): Promise<unknown> {
  return storeFor(env, container)
    .open(ALICE, serveCrypto.generateEphemeralKeyPair, serveCrypto.exportPublicKey)
    .catch((error: unknown) => error);
}

describe('serveExecutorIdentity', () => {
  it('signs as the dev target when the environment names neither target nor key (control)', async () => {
    const opened = (await openWith({})) as { offer: { keyId: string } };
    expect(opened.offer.keyId).toBe('dev-1');
  });

  it('refuses every open on a deployed target with no key, as a coded 503 naming the bws entry', async () => {
    const error = await openWith({ REDIACC_EXECUTOR_TARGET: 'bench-eu' });
    expect(error).toMatchObject({ code: 'EXECUTOR_IDENTITY_MISSING' });
    expect((error as Error).message).toContain('EXECUTOR_IDENTITY_KEY_BENCH_EU');
    expect(statusFor(error)).toMatchObject({ status: 503, code: 'EXECUTOR_IDENTITY_MISSING' });
  });

  it('refuses a container executor with no target instead of signing as dev (91d72e59.1)', async () => {
    for (const env of [{}, { REDIACC_EXECUTOR_TARGET: '  ' }]) {
      const error = await openWith(env, true);
      expect(error).toMatchObject({ code: 'EXECUTOR_IDENTITY_MISSING' });
      expect((error as Error).message).toContain('REDIACC_EXECUTOR_TARGET');
    }
    // Control: a container that names its target reaches the key check, and a daemon with no target is still dev.
    expect(await openWith({ REDIACC_EXECUTOR_TARGET: 'bench-eu' }, true)).toMatchObject({
      code: 'EXECUTOR_IDENTITY_MISSING',
    });
    expect(((await openWith({}, false)) as { offer: { keyId: string } }).offer.keyId).toBe('dev-1');
  });

  it('refuses a key that is not pinned', async () => {
    const rogue = generateKeyPairSync('ed25519')
      .privateKey.export({ format: 'der', type: 'pkcs8' })
      .toString('base64');
    const error = await openWith({
      REDIACC_EXECUTOR_TARGET: 'eu',
      REDIACC_EXECUTOR_IDENTITY_KEY: rogue,
    });
    expect(error).toMatchObject({ code: 'EXECUTOR_IDENTITY_KEY_NOT_PINNED' });
  });

  it('refuses the dev key on a deployed target', async () => {
    const { EXECUTOR_IDENTITY_DEV_PRIVATE_KEY } = await import('@rediacc/shared/config-crypto');
    const error = await openWith({
      REDIACC_EXECUTOR_TARGET: 'eu',
      REDIACC_EXECUTOR_IDENTITY_KEY: EXECUTOR_IDENTITY_DEV_PRIVATE_KEY,
    });
    expect(error).toMatchObject({ code: 'EXECUTOR_IDENTITY_WRONG_TARGET' });
  });

  it('names the bws entry per target', () => {
    expect(identityKeySecretName('eu')).toBe('EXECUTOR_IDENTITY_KEY_EU');
    expect(identityKeySecretName('bench-asia')).toBe('EXECUTOR_IDENTITY_KEY_BENCH_ASIA');
  });
});
