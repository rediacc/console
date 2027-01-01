/**
 * The AI catalog under ML-DSA-65 (PLAN-post-quantum S6, PQ2; PLAN-sma-onprem-ai OP16): an `ml-dsa-65`
 * catalog key verifies the pointer and manifest under `rediacc/model/v1`, both must name the key in
 * `key_id`, the manifest's `alg` must be the key's, a signature under another context is refused, and
 * the Ed25519 fixture catalog of the cutover window still verifies.
 */

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
  sign,
} from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MLDSA_CONTEXTS, mldsaKeyId } from '@rediacc/shared/config-crypto/mldsa65';
import { describe, expect, it } from 'vitest';
import {
  CatalogError,
  type CatalogErrorCode,
  catalogKeyId,
  type VerifyCatalogInput,
  verifyCatalog,
} from '../catalog.js';
import { type CatalogKey, PINNED_CATALOG_KEYS } from '../catalog-keys.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const read = (name: string): Buffer => readFileSync(join(dir, name));
const keys = JSON.parse(read('keys.json').toString()) as { catalog: string; detector: string };
const ed25519Key: CatalogKey = { alg: 'ed25519', key: keys.catalog };

interface MldsaSigner {
  pinned: CatalogKey;
  keyId: string;
  sign(data: Buffer, context?: string): Buffer;
}

function mldsaSigner(): MldsaSigner {
  const { publicKey, privateKey } = generateKeyPairSync('ml-dsa-65' as 'ed25519');
  const raw = (publicKey.export as (o: { format: string }) => Buffer)({ format: 'raw-public' });
  const pinned: CatalogKey = { alg: 'ml-dsa-65', key: raw.toString('base64') };
  return {
    pinned,
    keyId: catalogKeyId(pinned),
    sign: (data, context: string = MLDSA_CONTEXTS.model) =>
      Buffer.from(
        `${sign(null, data, {
          key: privateKey,
          context: Buffer.from(context),
        } as unknown as KeyObject).toString('base64')}\n`
      ),
  };
}

/** The fixture's own Ed25519 test key, derived from its label exactly as fixtures/generate.mts does. */
function ed25519Signer(): MldsaSigner {
  const seed = createHash('sha256').update('rediacc-test-ai-catalog-key').digest();
  const privateKey = createPrivateKey({
    key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]),
    format: 'der',
    type: 'pkcs8',
  });
  const spki = createPublicKey(privateKey).export({ format: 'der', type: 'spki' });
  const pinned: CatalogKey = { alg: 'ed25519', key: spki.subarray(12).toString('base64') };
  return {
    pinned,
    keyId: catalogKeyId(pinned),
    sign: (data) => Buffer.from(`${sign(null, data, privateKey).toString('base64')}\n`),
  };
}

interface Options {
  context?: string;
  manifestKeyId?: string | null;
  pointerKeyId?: string | null;
  alg?: string;
}

/** The fixture catalog re-issued under `signer` (any algorithm): `null` drops a key_id, a string overrides it. */
function mldsaCatalog(signer: MldsaSigner, opts: Options = {}): VerifyCatalogInput {
  const manifestObj = JSON.parse(read('manifest.json').toString()) as Record<string, unknown>;
  manifestObj.alg = opts.alg ?? 'ml-dsa-65';
  if (opts.manifestKeyId !== null) manifestObj.key_id = opts.manifestKeyId ?? signer.keyId;
  const manifest = Buffer.from(`${JSON.stringify(manifestObj, null, 2)}\n`);
  const pointerObj: Record<string, unknown> = {
    channel: 'stable',
    seq: 7,
    manifest_sha256: createHash('sha256').update(manifest).digest('hex'),
    published_at: '2026-12-06T00:00:01Z',
  };
  if (opts.pointerKeyId !== null) pointerObj.key_id = opts.pointerKeyId ?? signer.keyId;
  const pointer = Buffer.from(`${JSON.stringify(pointerObj, null, 2)}\n`);
  return {
    pointer,
    pointerSig: signer.sign(pointer, opts.context),
    manifest,
    manifestSig: signer.sign(manifest, opts.context),
  };
}

const ed25519Fixture = (): VerifyCatalogInput => ({
  pointer: read('channel-stable.json'),
  pointerSig: read('channel-stable.json.sig'),
  manifest: read('manifest.json'),
  manifestSig: read('manifest.json.sig'),
});

function codeOf(fn: () => unknown): CatalogErrorCode {
  try {
    fn();
  } catch (e) {
    if (e instanceof CatalogError) return e.code;
    throw e;
  }
  throw new Error('expected a CatalogError, none thrown');
}

describe('signed catalog under ML-DSA-65', () => {
  const signer = mldsaSigner();

  it('accepts a catalog signed by a pinned ML-DSA-65 key that names its key id', () => {
    const { pointer, manifest } = verifyCatalog(mldsaCatalog(signer), {
      channel: 'stable',
      keys: [signer.pinned],
    });
    expect(pointer.key_id).toBe(signer.keyId);
    expect(manifest.key_id).toBe(signer.keyId);
    expect(manifest.alg).toBe('ml-dsa-65');
    expect(manifest.models.map((m) => m.id)).toEqual(['fixture-12b', 'fixture-embed']);
  });

  it('the key id is the S6 id the shared primitive computes', async () => {
    expect(signer.keyId).toBe(await mldsaKeyId(Buffer.from(signer.pinned.key, 'base64')));
  });

  it('refuses a catalog signed under another context (the bundle context)', () => {
    const input = mldsaCatalog(signer, { context: MLDSA_CONTEXTS.bundle });
    expect(codeOf(() => verifyCatalog(input, { channel: 'stable', keys: [signer.pinned] }))).toBe(
      'bad-signature'
    );
  });

  it('refuses a manifest or a pointer without key_id under an ML-DSA-65 key', () => {
    for (const opts of [{ manifestKeyId: null }, { pointerKeyId: null }] as Options[]) {
      const input = mldsaCatalog(signer, opts);
      expect(codeOf(() => verifyCatalog(input, { channel: 'stable', keys: [signer.pinned] }))).toBe(
        'key-id'
      );
    }
  });

  it('refuses a key_id that names another key, even one that is also pinned', () => {
    const other = mldsaSigner();
    const input = mldsaCatalog(signer, { manifestKeyId: other.keyId });
    expect(
      codeOf(() => verifyCatalog(input, { channel: 'stable', keys: [other.pinned, signer.pinned] }))
    ).toBe('key-id');
  });

  it('refuses a malformed key_id as bad-shape', () => {
    const input = mldsaCatalog(signer, { pointerKeyId: 'NOT-HEX' });
    expect(codeOf(() => verifyCatalog(input, { channel: 'stable', keys: [signer.pinned] }))).toBe(
      'bad-shape'
    );
  });

  it('refuses a manifest whose alg is not the signing key algorithm', () => {
    const input = mldsaCatalog(signer, { alg: 'ed25519' });
    expect(codeOf(() => verifyCatalog(input, { channel: 'stable', keys: [signer.pinned] }))).toBe(
      'key-id'
    );
  });

  it('an ML-DSA-65 catalog is not verified by an Ed25519 key, nor the reverse', () => {
    expect(
      codeOf(() => verifyCatalog(mldsaCatalog(signer), { channel: 'stable', keys: [ed25519Key] }))
    ).toBe('bad-signature');
    expect(
      codeOf(() => verifyCatalog(ed25519Fixture(), { channel: 'stable', keys: [signer.pinned] }))
    ).toBe('bad-signature');
  });

  it('control: the Ed25519 fixture catalog still verifies, alone and beside an ML-DSA-65 key', () => {
    for (const trusted of [[ed25519Key], [signer.pinned, ed25519Key]]) {
      const { manifest } = verifyCatalog(ed25519Fixture(), { channel: 'stable', keys: trusted });
      expect(manifest.alg).toBe('ed25519');
      expect(manifest.key_id).toBeUndefined();
    }
  });

  it('an Ed25519 catalog may name its key id, and a wrong one is refused', () => {
    const ed = ed25519Signer();
    expect(ed.pinned.key).toBe(keys.catalog);
    const named = mldsaCatalog(ed, { alg: 'ed25519' });
    expect(verifyCatalog(named, { channel: 'stable', keys: [ed25519Key] }).manifest.key_id).toBe(
      catalogKeyId(ed25519Key)
    );
    const wrong = mldsaCatalog(ed, { alg: 'ed25519', pointerKeyId: signer.keyId });
    expect(codeOf(() => verifyCatalog(wrong, { channel: 'stable', keys: [ed25519Key] }))).toBe(
      'key-id'
    );
  });

  it('the shipped pinned list stays empty until the first signed publish', () => {
    expect(PINNED_CATALOG_KEYS).toEqual([]);
  });
});
