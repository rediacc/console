/**
 * The bundle manifest's `keyId` (PLAN-post-quantum S6, PQ2): a build records the signer's key id in
 * the signed manifest, and verification of an ML-DSA-65 bundle refuses a missing or wrong key id.
 * An Ed25519 bundle of the cutover window verifies with or without one.
 */

import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    vars ? `${key} ${JSON.stringify(vars)}` : key,
}));
vi.mock('../../core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn(), print: vi.fn() },
}));
vi.mock('../../../version.js', () => ({ VERSION: '1.0.0' }));
vi.mock('../../config/config-resources.js', () => ({ configService: {} }));

import { serverBundle } from '../bundle/build.js';
import { parseManifest } from '../bundle/manifest.js';
import { fingerprintOf, SIGNATURE_FILE, SIGNER_FILE, signBuild } from '../bundle/signing.js';
import { verifyBundle } from '../bundle/verify.js';
import { makeFake, signerOf } from './fakes.js';

const OUT = '/bundles/keyid';

async function built() {
  const fake = makeFake();
  await serverBundle(fake.deps, { out: OUT, tag: '1.2' });
  return fake;
}

/** Rewrite manifest.json (and its sum) with `edit`, then re-sign it with `alg`. */
function resign(
  fake: Awaited<ReturnType<typeof built>>,
  edit: (raw: Record<string, unknown>) => void,
  alg: 'ml-dsa-65' | 'ed25519'
): string {
  const raw = JSON.parse(fake.files[`${OUT}/manifest.json`]) as Record<string, unknown>;
  edit(raw);
  const text = `${JSON.stringify(raw, null, 2)}\n`;
  fake.files[`${OUT}/manifest.json`] = text;
  const sum = createHash('sha256').update(text).digest('hex');
  fake.files[`${OUT}/SHA256SUMS`] = fake.files[`${OUT}/SHA256SUMS`].replace(
    /^[0-9a-f]{64}( {2}manifest\.json)$/m,
    `${sum}$1`
  );
  const signed = signBuild(text, alg);
  fake.files[`${OUT}/${SIGNER_FILE}`] = `${signed.publicKey}\n`;
  fake.files[`${OUT}/${SIGNATURE_FILE}`] = `${signed.signature}\n`;
  return signed.fingerprint;
}

describe('bundle manifest keyId', () => {
  it('a build writes keyId = the signer fingerprint prefix (16 hex) into manifest.json', async () => {
    const fake = await built();
    const manifest = parseManifest(fake.files[`${OUT}/manifest.json`]);
    const fingerprint = fingerprintOf(fake.files[`${OUT}/${SIGNER_FILE}`]);
    expect(manifest.keyId).toMatch(/^[0-9a-f]{16}$/);
    expect(manifest.keyId).toBe(fingerprint?.slice(0, 16));
  });

  it('parseManifest refuses a keyId that is not 16 hex', async () => {
    const fake = await built();
    const raw = JSON.parse(fake.files[`${OUT}/manifest.json`]) as Record<string, unknown>;
    raw.keyId = 'xyz';
    expect(() => parseManifest(JSON.stringify(raw))).toThrow(/manifestShape/);
  });

  it('an ML-DSA-65 bundle with its keyId verifies', async () => {
    const fake = await built();
    await expect(verifyBundle(fake.deps, OUT, signerOf(fake.files, OUT))).resolves.toBeDefined();
  });

  it('refuses an ML-DSA-65 bundle whose manifest has no keyId', async () => {
    const fake = await built();
    const fingerprint = resign(fake, (raw) => delete raw.keyId, 'ml-dsa-65');
    await expect(verifyBundle(fake.deps, OUT, fingerprint)).rejects.toThrow(/manifestShape/);
  });

  it('refuses an ML-DSA-65 bundle whose keyId is another key', async () => {
    const fake = await built();
    const fingerprint = resign(fake, (raw) => (raw.keyId = '0123456789abcdef'), 'ml-dsa-65');
    await expect(verifyBundle(fake.deps, OUT, fingerprint)).rejects.toThrow(/manifestShape/);
  });

  it('control: an Ed25519 bundle without keyId still verifies', async () => {
    const fake = await built();
    const fingerprint = resign(fake, (raw) => delete raw.keyId, 'ed25519');
    await expect(verifyBundle(fake.deps, OUT, fingerprint)).resolves.toBeDefined();
  });
});
