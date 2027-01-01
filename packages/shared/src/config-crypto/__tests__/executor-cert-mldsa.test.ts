/**
 * Company executor certificates under an ML-DSA-65 root (PLAN-post-quantum S6, context
 * `rediacc/executor-cert/v1`): a certificate verifies only under the pinned ML-DSA root it names,
 * carries the root's key id inside the signed payload, and is refused under any other purpose.
 * Ed25519 roots keep verifying beside it during the cutover window.
 */
import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { WK_PRODUCT_DOMAIN } from '../../config/well-known.generated.js';
import { fromBase64, toBase64 } from '../aes.js';
import {
  EXECUTOR_CERT_VALIDITY_MS,
  ExecutorCertError,
  executorCertPayload,
  loadExecutorCertMldsaSigner,
  loadExecutorCertSigner,
  type SignedExecutorCert,
  verifyExecutorCert,
} from '../executor-cert.js';
import type { ExecutorCertRoot } from '../executor-identity-keys.js';
import { generateMldsaSeed, importMldsaSeed, mldsaSign } from '../mldsa65.js';

const NOW = 1_800_000_000_000;
const SEED_EU = generateMldsaSeed();
const SEED_OTHER = generateMldsaSeed();
const ED_ROOT = generateKeyPairSync('ed25519');
const ED_ROOT_SPKI = ED_ROOT.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
const ED_ROOT_PKCS8 = ED_ROOT.privateKey
  .export({ format: 'der', type: 'pkcs8' })
  .toString('base64');
const COMPANY_SPKI = generateKeyPairSync('ed25519')
  .publicKey.export({ format: 'der', type: 'spki' })
  .toString('base64');
const HOSTS = [`acme.${WK_PRODUCT_DOMAIN}`] as const;

async function roots(): Promise<ExecutorCertRoot[]> {
  const eu = await importMldsaSeed(SEED_EU);
  return [
    { keyId: 'root-eu-pq', region: 'eu', targets: ['company'], publicKeySpki: eu.publicKeyBase64 },
    { keyId: 'root-eu-ed', region: 'eu', targets: ['company'], publicKeySpki: ED_ROOT_SPKI },
  ];
}

function claims() {
  return {
    companyId: 'c0123456789abcdef',
    region: 'eu',
    hosts: HOSTS,
    publicKeySpki: COMPANY_SPKI,
    issuedAt: NOW,
    notAfter: NOW + EXECUTOR_CERT_VALIDITY_MS,
  };
}

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ExecutorCertError) return error.code;
    throw error;
  }
  return 'accepted';
}

describe('executor certificate under an ML-DSA-65 root', () => {
  it('signs a certificate whose payload names the root key id and that verifies', async () => {
    const pinned = await roots();
    const signer = await loadExecutorCertMldsaSigner(SEED_EU, pinned);
    const cert = await signer.sign(claims());
    expect(cert.rootKeyId).toBe('root-eu-pq');
    expect(fromBase64(cert.signature).length).toBe(3309);
    const key = await importMldsaSeed(SEED_EU);
    expect((JSON.parse(cert.payload) as { keyId: string }).keyId).toBe(key.keyId);
    const verified = await verifyExecutorCert(cert, { now: NOW, host: HOSTS[0] }, pinned);
    expect(verified.companyId).toBe('c0123456789abcdef');
  });

  it('keeps Ed25519 roots verifying beside it', async () => {
    const pinned = await roots();
    const signer = await loadExecutorCertSigner(ED_ROOT_PKCS8, pinned);
    const cert = await signer.sign(claims());
    expect(await code(verifyExecutorCert(cert, { now: NOW }, pinned))).toBe('accepted');
  });

  it('refuses a seed that is not a pinned root', async () => {
    expect(await code(loadExecutorCertMldsaSigner(SEED_OTHER, await roots()))).toBe(
      'EXECUTOR_CERT_ROOT_NOT_PINNED'
    );
  });

  it('refuses a pinned root that does not vouch for company targets, for either algorithm', async () => {
    const noTargets = (await roots()).map((r) => ({ ...r, targets: [] as string[] }));
    expect(await code(loadExecutorCertMldsaSigner(SEED_EU, noTargets))).toBe(
      'EXECUTOR_CERT_ROOT_NOT_PINNED'
    );
    expect(await code(loadExecutorCertSigner(ED_ROOT_PKCS8, noTargets))).toBe(
      'EXECUTOR_CERT_ROOT_NOT_PINNED'
    );
  });

  it('refuses a payload whose keyId names another key, and passes with it restored', async () => {
    const pinned = await roots();
    const key = await importMldsaSeed(SEED_EU);
    const sign = async (keyId: string): Promise<SignedExecutorCert> => {
      const payload = executorCertPayload({ v: 1, ...claims() }, keyId);
      const sig = await mldsaSign('executorCert', key, new TextEncoder().encode(payload));
      return { payload, rootKeyId: 'root-eu-pq', signature: toBase64(sig) };
    };
    expect(
      await code(verifyExecutorCert(await sign('0000000000000000'), { now: NOW }, pinned))
    ).toBe('EXECUTOR_CERT_BAD_SIGNATURE');
    expect(await code(verifyExecutorCert(await sign(key.keyId), { now: NOW }, pinned))).toBe(
      'accepted'
    );
  });

  it('refuses a signature made under another purpose context', async () => {
    const pinned = await roots();
    const key = await importMldsaSeed(SEED_EU);
    const payload = executorCertPayload({ v: 1, ...claims() }, key.keyId);
    const sig = await mldsaSign('report', key, new TextEncoder().encode(payload));
    const cert = { payload, rootKeyId: 'root-eu-pq', signature: toBase64(sig) };
    expect(await code(verifyExecutorCert(cert, { now: NOW }, pinned))).toBe(
      'EXECUTOR_CERT_BAD_SIGNATURE'
    );
  });

  it('refuses an Ed25519-length signature under an ML-DSA root', async () => {
    const pinned = await roots();
    const signer = await loadExecutorCertSigner(ED_ROOT_PKCS8, pinned);
    const cert = await signer.sign(claims());
    expect(
      await code(verifyExecutorCert({ ...cert, rootKeyId: 'root-eu-pq' }, { now: NOW }, pinned))
    ).toBe('EXECUTOR_CERT_BAD_SIGNATURE');
  });
});
