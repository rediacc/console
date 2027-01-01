/**
 * The identity `rdc serve` signs session offers with: a deployed target refuses every open without
 * its pinned key, with a coded error naming the secret; the dev target signs with the public dev key.
 */
import { generateKeyPairSync } from 'node:crypto';
import { WK_PRODUCT_DOMAIN } from '@rediacc/shared/config/well-known.generated';
import {
  decodeExecutorCertHeader,
  EXECUTOR_CERT_VALIDITY_MS,
  EXECUTOR_IDENTITY_KEYS,
  type ExecutorCertRoot,
  encodeExecutorCertHeader,
  loadExecutorCertSigner,
  loadExecutorIdentity,
  verifyExecutorSessionOffer,
} from '@rediacc/shared/config-crypto';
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

describe('company executor identity', () => {
  function pair(): { spki: string; pkcs8: string } {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    return {
      spki: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
      pkcs8: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
    };
  }
  const ROOT = pair();
  const COMPANY = pair();
  const ROOTS: readonly ExecutorCertRoot[] = [
    { keyId: 'root-eu-test', region: 'eu', targets: ['company'], publicKeySpki: ROOT.spki },
  ];
  const HOST = `acme.${WK_PRODUCT_DOMAIN}`;

  async function certFor(publicKeySpki: string, issuedAt = Date.now()) {
    const signer = await loadExecutorCertSigner(ROOT.pkcs8, ROOTS);
    return signer.sign({
      companyId: 'c0123456789abcdef',
      region: 'eu',
      hosts: [HOST],
      publicKeySpki,
      issuedAt,
      notAfter: issuedAt + EXECUTOR_CERT_VALIDITY_MS,
    });
  }

  function companyStore(): SessionStore {
    return new SessionStore({
      identity: () => loadExecutorIdentity(COMPANY.pkcs8, 'company', EXECUTOR_IDENTITY_KEYS, ROOTS),
    });
  }

  it('attaches the certificate the account Worker handed over, and a client on the host verifies it (control)', async () => {
    const certificate = await certFor(COMPANY.spki);
    // The header form the account Worker sends is what the server decodes.
    const decoded = decodeExecutorCertHeader(encodeExecutorCertHeader(certificate));
    const opened = await companyStore().open(
      ALICE,
      serveCrypto.generateEphemeralKeyPair,
      serveCrypto.exportPublicKey,
      decoded
    );
    expect(opened.offer.certificate).toEqual(certificate);
    const verified = await verifyExecutorSessionOffer(
      opened.offer,
      {
        sessionId: opened.sessionId,
        orgId: ALICE.orgId,
        target: 'company',
        host: HOST,
        now: Date.now(),
      },
      EXECUTOR_IDENTITY_KEYS,
      ROOTS
    );
    expect(verified.company).toEqual({ companyId: 'c0123456789abcdef', region: 'eu' });
  });

  it('refuses an open without a certificate, with one for another key, and with an expired one', async () => {
    const open = (cert?: Awaited<ReturnType<typeof certFor>>) =>
      companyStore()
        .open(ALICE, serveCrypto.generateEphemeralKeyPair, serveCrypto.exportPublicKey, cert)
        .catch((error: unknown) => error);
    const missing = await open();
    expect(missing).toMatchObject({ code: 'EXECUTOR_IDENTITY_CERT_MISSING' });
    expect(statusFor(missing)).toMatchObject({ code: 'EXECUTOR_IDENTITY_CERT_MISSING' });
    expect(await open(await certFor(pair().spki))).toMatchObject({
      code: 'EXECUTOR_CERT_WRONG_KEY',
    });
    expect(
      await open(await certFor(COMPANY.spki, Date.now() - 2 * EXECUTOR_CERT_VALIDITY_MS))
    ).toMatchObject({
      code: 'EXECUTOR_CERT_EXPIRED',
    });
    expect(decodeExecutorCertHeader(undefined)).toBeUndefined();
    expect(decodeExecutorCertHeader('%%%')).toBeUndefined();
  });

  it('a company target with no key names the onboarding secret, not a bws entry', async () => {
    const error = await openWith({ REDIACC_EXECUTOR_TARGET: 'company' }, true);
    expect(error).toMatchObject({ code: 'EXECUTOR_IDENTITY_MISSING' });
    expect((error as Error).message).toContain('proxy-<company>');
  });

  it('serveExecutorIdentity loads a company key for the company target, unpinned', async () => {
    const identity = await serveExecutorIdentity(
      { REDIACC_EXECUTOR_TARGET: 'company', REDIACC_EXECUTOR_IDENTITY_KEY: COMPANY.pkcs8 },
      { container: true }
    )();
    expect(identity).toMatchObject({
      target: 'company',
      keyId: 'company',
      publicKeySpki: COMPANY.spki,
    });
  });
});
