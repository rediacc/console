/**
 * The signer entrypoint's `certifyExecutorKey` RPC (docs/DESIGN-EXECUTOR-SIGNER.md): the caller is
 * the binding props, never an argument, and every refusal answers a SIGNER_* code without signing.
 * The certificate content is covered with an injected root in
 * private/account/tests/integration/executor-cert.test.ts; here no pinned root's private half
 * exists, so the checks that run before a signature are what this file drives.
 */
import { describe, expect, it } from 'vitest';
import { WK_PRODUCT_DOMAIN } from '../../../../packages/shared/src/config/well-known.generated.js';
import { omitKey } from '../../../../packages/shared/src/utils/omit-key.js';
import { LicenseSigner } from '../index.js';

async function ed25519(): Promise<{ spki: string; pkcs8: string }> {
  const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  return {
    spki: b64((await crypto.subtle.exportKey('spki', pair.publicKey)) as ArrayBuffer),
    pkcs8: b64((await crypto.subtle.exportKey('pkcs8', pair.privateKey)) as ArrayBuffer),
  };
}

const COMPANY_KEY = (await ed25519()).spki;
const UNPINNED_ROOT = (await ed25519()).pkcs8;

const CONTROL = {
  prepare: () => ({
    bind: () => ({ all: () => Promise.resolve({ results: [] }) }),
  }),
};

function signer(props: unknown, env: Record<string, unknown> = {}): LicenseSigner {
  const ctor = LicenseSigner as unknown as new (ctx: unknown, env: unknown) => LicenseSigner;
  return new ctor({ props }, { REGION: 'eu', CONTROL, SHARED: CONTROL, ...env });
}

const ENTERPRISE = {
  tier: 'enterprise',
  companyId: 'c0123456789abcdef',
  region: 'eu',
  hosts: [`acme.${WK_PRODUCT_DOMAIN}`],
};

describe('LicenseSigner.certifyExecutorKey', () => {
  it('refuses a shared caller and a preview caller', async () => {
    expect(await signer({ tier: 'shared', region: 'eu' }).certifyExecutorKey(COMPANY_KEY)).toEqual({
      ok: false,
      reason: 'SIGNER_TIER_FORBIDDEN',
    });
    expect(
      await signer({
        tier: 'preview',
        name: 'pv-a-b-c',
        host: 'pv-a-b-c.example.com',
        region: 'eu',
      }).certifyExecutorKey(COMPANY_KEY)
    ).toEqual({ ok: false, reason: 'SIGNER_TIER_FORBIDDEN' });
  });

  it('refuses an enterprise caller whose props carry no host list', async () => {
    const hostless = omitKey(ENTERPRISE, 'hosts');
    expect(await signer(hostless).certifyExecutorKey(COMPANY_KEY)).toEqual({
      ok: false,
      reason: 'SIGNER_HOSTS_INVALID',
    });
  });

  it('refuses a caller of another region', async () => {
    expect(await signer({ ...ENTERPRISE, region: 'us' }).certifyExecutorKey(COMPANY_KEY)).toEqual({
      ok: false,
      reason: 'SIGNER_WRONG_REGION',
    });
  });

  it('refuses every certificate while the root is unset', async () => {
    expect(await signer(ENTERPRISE).certifyExecutorKey(COMPANY_KEY)).toEqual({
      ok: false,
      reason: 'SIGNER_CERT_ROOT_UNSET',
    });
  });

  it('answers SIGNER_UNAVAILABLE for a root that is not pinned, naming no value', async () => {
    await expect(
      signer(ENTERPRISE, { EXECUTOR_CERT_ROOT: UNPINNED_ROOT }).certifyExecutorKey(COMPANY_KEY)
    ).rejects.toThrow('SIGNER_UNAVAILABLE');
  });

  it('refuses a delegated signer, which has no control database', async () => {
    expect(
      await signer(ENTERPRISE, { CONTROL: undefined }).certifyExecutorKey(COMPANY_KEY)
    ).toEqual({ ok: false, reason: 'SIGNER_TIER_FORBIDDEN' });
  });
});
