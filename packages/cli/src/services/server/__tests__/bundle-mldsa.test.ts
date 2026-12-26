/**
 * The bundle signature under ML-DSA-65 (PLAN-post-quantum S6, PQ2): a build signs with ML-DSA-65
 * under `rediacc/bundle/v1`, the fingerprint lives in the S6 key-id domain, a signature under any
 * other context is refused, and an Ed25519 bundle of the cutover window still verifies.
 */

import { generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import { MLDSA_CONTEXTS, mldsaKeyId } from '@rediacc/shared/config-crypto/mldsa65';
import { describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ version: '1.0.0' }));

vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    vars ? `${key} ${JSON.stringify(vars)}` : key,
}));
vi.mock('../../core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn(), print: vi.fn() },
}));
vi.mock('../../../version.js', () => ({
  get VERSION() {
    return m.version;
  },
}));
vi.mock('../../config/config-resources.js', () => ({ configService: {} }));

import { serverBundle } from '../bundle/build.js';
import {
  createBuildSigner,
  fingerprintOf,
  SIGNATURE_FILE,
  SIGNER_FILE,
  signatureHolds,
  signBuild,
} from '../bundle/signing.js';
import { verifyBundle } from '../bundle/verify.js';
import { makeFake, signerOf } from './fakes.js';

const OUT = '/bundles/pq';
const TEXT = '{"schema":1,"note":"bundle manifest"}\n';

/** An ML-DSA-65 signature over `text` under `context`, with the key's raw public half. */
function mldsaUnder(context: string, text: string): { publicKey: string; signature: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ml-dsa-65' as 'ed25519');
  const raw = (publicKey.export as (o: { format: string }) => Buffer)({ format: 'raw-public' });
  const signature = sign(null, Buffer.from(text), {
    key: privateKey,
    context: Buffer.from(context),
  } as unknown as KeyObject);
  return { publicKey: raw.toString('base64'), signature: signature.toString('base64') };
}

describe('bundle signing under ML-DSA-65', () => {
  it('signs with ML-DSA-65 by default: 1952-byte key, 3309-byte signature, verifies', () => {
    const signed = signBuild(TEXT);
    expect(signed.alg).toBe('ml-dsa-65');
    expect(Buffer.from(signed.publicKey, 'base64')).toHaveLength(1952);
    expect(Buffer.from(signed.signature, 'base64')).toHaveLength(3309);
    expect(signatureHolds(TEXT, signed.signature, signed.publicKey)).toBe(true);
  });

  it('the fingerprint is sha256("ML-DSA-65" || key) and opens with the S6 key id', async () => {
    const signer = createBuildSigner();
    expect(signer.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(fingerprintOf(signer.publicKey)).toBe(signer.fingerprint);
    const keyId = await mldsaKeyId(Buffer.from(signer.publicKey, 'base64'));
    expect(signer.keyId).toBe(keyId);
    expect(signer.fingerprint.startsWith(keyId)).toBe(true);
  });

  it('refuses a changed manifest text', () => {
    const signed = signBuild(TEXT);
    expect(signatureHolds(`${TEXT} `, signed.signature, signed.publicKey)).toBe(false);
  });

  it('refuses a signature made under another context (the model context, none)', () => {
    const model = mldsaUnder(MLDSA_CONTEXTS.model, TEXT);
    expect(signatureHolds(TEXT, model.signature, model.publicKey)).toBe(false);
    const empty = mldsaUnder('', TEXT);
    expect(signatureHolds(TEXT, empty.signature, empty.publicKey)).toBe(false);
  });

  it('control: the same helper under the bundle context verifies', () => {
    const bundle = mldsaUnder(MLDSA_CONTEXTS.bundle, TEXT);
    expect(signatureHolds(TEXT, bundle.signature, bundle.publicKey)).toBe(true);
  });

  it('refuses a signature whose length does not fit the key, and an unknown key length', () => {
    const ml = signBuild(TEXT);
    const ed = signBuild(TEXT, 'ed25519');
    expect(signatureHolds(TEXT, ed.signature, ml.publicKey)).toBe(false);
    expect(signatureHolds(TEXT, ml.signature, ed.publicKey)).toBe(false);
    expect(signatureHolds(TEXT, ml.signature, Buffer.alloc(100).toString('base64'))).toBe(false);
    expect(fingerprintOf(Buffer.alloc(100).toString('base64'))).toBeNull();
  });

  it('control: an Ed25519 build signature still verifies, fingerprint = sha256(raw key)', () => {
    const ed = signBuild(TEXT, 'ed25519');
    expect(ed.alg).toBe('ed25519');
    expect(Buffer.from(ed.publicKey, 'base64')).toHaveLength(32);
    expect(signatureHolds(TEXT, ed.signature, ed.publicKey)).toBe(true);
    expect(fingerprintOf(ed.publicKey)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('a built bundle under ML-DSA-65', () => {
  async function built() {
    m.version = '1.0.0';
    const fake = makeFake();
    const manifest = await serverBundle(fake.deps, { out: OUT, tag: '1.2' });
    return { fake, manifest };
  }

  it('writes an ML-DSA-65 signer.pub and verifyBundle accepts it by its fingerprint', async () => {
    const { fake, manifest } = await built();
    expect(Buffer.from(fake.files[`${OUT}/${SIGNER_FILE}`].trim(), 'base64')).toHaveLength(1952);
    await expect(verifyBundle(fake.deps, OUT, signerOf(fake.files, OUT))).resolves.toEqual(
      manifest
    );
  });

  it('refuses a bundle re-signed under the model context by the same-shaped key', async () => {
    const { fake } = await built();
    const text = fake.files[`${OUT}/manifest.json`];
    const other = mldsaUnder(MLDSA_CONTEXTS.model, text);
    fake.files[`${OUT}/${SIGNER_FILE}`] = `${other.publicKey}\n`;
    fake.files[`${OUT}/${SIGNATURE_FILE}`] = `${other.signature}\n`;
    await expect(verifyBundle(fake.deps, OUT, signerOf(fake.files, OUT))).rejects.toThrow(
      /badSignature/
    );
  });

  it('control: an Ed25519-signed bundle of the cutover window still verifies', async () => {
    const { fake, manifest } = await built();
    const ed = signBuild(fake.files[`${OUT}/manifest.json`], 'ed25519');
    fake.files[`${OUT}/${SIGNER_FILE}`] = `${ed.publicKey}\n`;
    fake.files[`${OUT}/${SIGNATURE_FILE}`] = `${ed.signature}\n`;
    await expect(verifyBundle(fake.deps, OUT, ed.fingerprint)).resolves.toEqual(manifest);
  });
});
