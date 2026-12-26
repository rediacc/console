/**
 * The executor encryption key (PLAN-config-unlock-security Design E6): derived from the identity
 * key, signed by it, verified through the pinned key or the company certificate. Every refusal has
 * a control that passes with the one input changed back.
 */
import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { omitKey } from '../../utils/omit-key.js';
import { toBase64 } from '../aes.js';
import { loadExecutorCertSigner } from '../executor-cert.js';
import { isX25519Spki } from '../executor-enc-derive.js';
import { signExecutorEncryptionKey, verifyExecutorEncryptionKey } from '../executor-enc-key.js';
import { ExecutorIdentityError, loadExecutorIdentity } from '../executor-identity.js';
import type { ExecutorCertRoot, ExecutorIdentityKey } from '../executor-identity-keys.js';

const NOW = 1_800_000_000_000;

function freshPair(): { spki: string; pkcs8: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    spki: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
    pkcs8: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
  };
}

const EU = freshPair();
const BENCH = freshPair();
const KEYS: readonly ExecutorIdentityKey[] = [
  { keyId: 'test-eu-1', targets: ['eu'], publicKeySpki: EU.spki },
  { keyId: 'test-bench-1', targets: ['bench-eu'], publicKeySpki: BENCH.spki },
];
const ROOT = freshPair();
const ROOTS: readonly ExecutorCertRoot[] = [
  { keyId: 'root-test-eu', region: 'eu', targets: ['company'], publicKeySpki: ROOT.spki },
];

async function refusal(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ExecutorIdentityError) return error.code;
    throw error;
  }
  return 'accepted';
}

async function sealOpens(publicSpki: string, privateKey: CryptoKey): Promise<boolean> {
  const eph = (await crypto.subtle.generateKey({ name: 'X25519' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const pub = await crypto.subtle.importKey(
    'spki',
    Uint8Array.from(atob(publicSpki), (c) => c.charCodeAt(0)),
    { name: 'X25519' },
    false,
    []
  );
  const a = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'X25519', public: pub }, eph.privateKey, 256)
  );
  const b = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'X25519', public: eph.publicKey }, privateKey, 256)
  );
  return toBase64(a) === toBase64(b);
}

describe('the derived encryption key', () => {
  it('is an X25519 key whose private half matches its public half, the same on every load', async () => {
    const first = await loadExecutorIdentity(EU.pkcs8, 'eu', KEYS, ROOTS);
    const second = await loadExecutorIdentity(EU.pkcs8, 'eu', KEYS, ROOTS);
    expect(isX25519Spki(first.encryptionKey.publicKeySpki)).toBe(true);
    expect(second.encryptionKey.publicKeySpki).toBe(first.encryptionKey.publicKeySpki);
    expect(first.encryptionKey.privateKey.extractable).toBe(false);
    expect(await sealOpens(first.encryptionKey.publicKeySpki, first.encryptionKey.privateKey)).toBe(
      true
    );
  });

  it('differs per identity key (control: the same key derives the same)', async () => {
    const eu = await loadExecutorIdentity(EU.pkcs8, 'eu', KEYS, ROOTS);
    const bench = await loadExecutorIdentity(BENCH.pkcs8, 'bench-eu', KEYS, ROOTS);
    expect(bench.encryptionKey.publicKeySpki).not.toBe(eu.encryptionKey.publicKeySpki);
  });
});

describe('verifyExecutorEncryptionKey', () => {
  it('accepts a statement the pinned key signed for the expected target (control)', async () => {
    const identity = await loadExecutorIdentity(EU.pkcs8, 'eu', KEYS, ROOTS);
    const statement = await signExecutorEncryptionKey(identity);
    const verified = await verifyExecutorEncryptionKey(
      statement,
      { target: 'eu', now: NOW },
      KEYS,
      ROOTS
    );
    expect(verified.encryptionKeySpki).toBe(identity.encryptionKey.publicKeySpki);
    expect(verified.signerFingerprint).toBe(identity.fingerprint);
  });

  it('refuses a swapped encryption key (control: the signed key verifies)', async () => {
    const identity = await loadExecutorIdentity(EU.pkcs8, 'eu', KEYS, ROOTS);
    const statement = await signExecutorEncryptionKey(identity);
    const rogue = await loadExecutorIdentity(BENCH.pkcs8, 'bench-eu', KEYS, ROOTS);
    const swapped = {
      ...statement,
      payload: statement.payload.replace(
        identity.encryptionKey.publicKeySpki,
        rogue.encryptionKey.publicKeySpki
      ),
    };
    expect(swapped.payload).not.toBe(statement.payload);
    expect(
      await refusal(verifyExecutorEncryptionKey(swapped, { target: 'eu', now: NOW }, KEYS, ROOTS))
    ).toBe('EXECUTOR_IDENTITY_BAD_SIGNATURE');
    expect(
      await refusal(verifyExecutorEncryptionKey(statement, { target: 'eu', now: NOW }, KEYS, ROOTS))
    ).toBe('accepted');
  });

  it('refuses a statement for another target, and an unknown host', async () => {
    const bench = await loadExecutorIdentity(BENCH.pkcs8, 'bench-eu', KEYS, ROOTS);
    const statement = await signExecutorEncryptionKey(bench);
    expect(
      await refusal(verifyExecutorEncryptionKey(statement, { target: 'eu', now: NOW }, KEYS, ROOTS))
    ).toBe('EXECUTOR_IDENTITY_WRONG_TARGET');
    expect(
      await refusal(
        verifyExecutorEncryptionKey(statement, { target: 'bench-eu', now: NOW }, KEYS, ROOTS)
      )
    ).toBe('accepted');
    expect(
      await refusal(verifyExecutorEncryptionKey(statement, { target: null, now: NOW }, KEYS, ROOTS))
    ).toBe('EXECUTOR_IDENTITY_UNKNOWN_TARGET');
  });

  it('refuses a session offer signature presented as a statement (domain separation)', async () => {
    const identity = await loadExecutorIdentity(EU.pkcs8, 'eu', KEYS, ROOTS);
    const offer = await identity.sign({
      ephemeralPub: identity.encryptionKey.publicKeySpki,
      sessionId: 's',
      orgId: 'o',
      expiresAt: NOW,
    });
    const statement = await signExecutorEncryptionKey(identity);
    const crossed = { ...statement, signature: offer.signature };
    expect(
      await refusal(verifyExecutorEncryptionKey(crossed, { target: 'eu', now: NOW }, KEYS, ROOTS))
    ).toBe('EXECUTOR_IDENTITY_BAD_SIGNATURE');
  });

  describe('a company executor', () => {
    const COMPANY = freshPair();
    const HOST = 'console.acme.example';

    async function certified(hosts: string[], notAfter = NOW + 86_400_000) {
      const signer = await loadExecutorCertSigner(ROOT.pkcs8, ROOTS);
      return signer.sign({
        companyId: 'c0001',
        region: 'eu',
        hosts,
        publicKeySpki: COMPANY.spki,
        issuedAt: NOW - 1000,
        notAfter,
      });
    }

    it('verifies through the certificate naming the host (control), and refuses another host', async () => {
      const identity = await loadExecutorIdentity(COMPANY.pkcs8, 'company', KEYS, ROOTS);
      const certificate = await certified([HOST]);
      const statement = await signExecutorEncryptionKey(identity, { certificate, now: NOW });
      const ok = await verifyExecutorEncryptionKey(
        statement,
        { target: 'company', host: HOST, now: NOW },
        KEYS,
        ROOTS
      );
      expect(ok.company).toEqual({ companyId: 'c0001', region: 'eu' });
      expect(ok.encryptionKeySpki).toBe(identity.encryptionKey.publicKeySpki);
      expect(
        await refusal(
          verifyExecutorEncryptionKey(
            statement,
            { target: 'company', host: 'console.other.example', now: NOW },
            KEYS,
            ROOTS
          )
        )
      ).toBe('EXECUTOR_CERT_WRONG_HOST');
    });

    it('refuses a statement without its certificate, and signing without one', async () => {
      const identity = await loadExecutorIdentity(COMPANY.pkcs8, 'company', KEYS, ROOTS);
      const certificate = await certified([HOST]);
      const statement = await signExecutorEncryptionKey(identity, { certificate, now: NOW });
      const bare = omitKey(statement, 'certificate');
      expect(
        await refusal(
          verifyExecutorEncryptionKey(
            bare,
            { target: 'company', host: HOST, now: NOW },
            KEYS,
            ROOTS
          )
        )
      ).toBe('EXECUTOR_IDENTITY_CERT_MISSING');
      expect(await refusal(signExecutorEncryptionKey(identity))).toBe(
        'EXECUTOR_IDENTITY_CERT_MISSING'
      );
    });
  });
});
