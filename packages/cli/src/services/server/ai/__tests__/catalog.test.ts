import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CatalogError,
  type CatalogErrorCode,
  catalogSha256,
  verifyCatalog,
  verifyObject,
  verifyObjectAgainst,
} from '../catalog.js';
import { PINNED_CATALOG_KEYS } from '../catalog-keys.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const read = (name: string): Buffer => readFileSync(join(dir, name));
const keys = JSON.parse(read('keys.json').toString()) as { catalog: string; detector: string };
const trusted = [{ alg: 'ed25519' as const, key: keys.catalog }];

const good = () => ({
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

describe('signed catalog (OP3)', () => {
  it('accepts the fixture catalog signed by the test key', () => {
    const { pointer, manifest } = verifyCatalog(good(), { channel: 'stable', keys: trusted });
    expect(pointer.seq).toBe(7);
    expect(manifest.models.map((m) => m.id)).toEqual(['fixture-12b', 'fixture-embed']);
  });

  it('re-verifies at the same seq but refuses a lower one (replay)', () => {
    expect(() =>
      verifyCatalog(good(), { channel: 'stable', keys: trusted, minSeq: 7 })
    ).not.toThrow();
    expect(
      codeOf(() => verifyCatalog(good(), { channel: 'stable', keys: trusted, minSeq: 8 }))
    ).toBe('replay');
  });

  it('refuses a bad signature on the pointer and on the manifest', () => {
    const p = good();
    p.pointer = Buffer.from(p.pointer.toString().replace('"seq": 7', '"seq": 9'));
    expect(codeOf(() => verifyCatalog(p, { channel: 'stable', keys: trusted }))).toBe(
      'bad-signature'
    );
    const m = good();
    m.manifest = Buffer.from(m.manifest.toString().replace('fixture-12b', 'fixture-evil'));
    // The pointer digest check fires first for an altered manifest, so re-point at the altered bytes with a valid pointer signature is impossible: assert the manifest signature on its own.
    expect(codeOf(() => verifyCatalog(m, { channel: 'stable', keys: trusted }))).toBe(
      'manifest-digest'
    );
    const swapped = { ...good(), manifestSig: read('channel-stable.json.sig') };
    expect(codeOf(() => verifyCatalog(swapped, { channel: 'stable', keys: trusted }))).toBe(
      'bad-signature'
    );
  });

  it('refuses a pointer signed by the detector key', () => {
    const forged = { ...good(), pointerSig: read('channel-stable.detector-signed.json.sig') };
    expect(codeOf(() => verifyCatalog(forged, { channel: 'stable', keys: trusted }))).toBe(
      'bad-signature'
    );
    // Even when the detector key is the only key a verifier was given, the catalog key is what is pinned.
    expect(
      codeOf(() =>
        verifyCatalog(good(), { channel: 'stable', keys: [{ alg: 'ed25519', key: keys.detector }] })
      )
    ).toBe('bad-signature');
  });

  it('refuses a pointer signed for another channel', () => {
    expect(codeOf(() => verifyCatalog(good(), { channel: 'edge', keys: trusted }))).toBe(
      'channel-mismatch'
    );
  });

  it('refuses everything when no key is pinned (OP9 supplies the real key)', () => {
    expect(PINNED_CATALOG_KEYS).toEqual([]);
    expect(codeOf(() => verifyCatalog(good(), { channel: 'stable' }))).toBe('keyless');
  });

  describe('objects', () => {
    const { manifest } = verifyCatalog(good(), { channel: 'stable', keys: trusted });
    const entry = manifest.models[0].files[0];
    const bytes = read(join('objects', entry.sha256));

    it('accepts an object matching size and sha256', () => {
      expect(
        verifyObject(manifest, { sha256: catalogSha256(bytes), bytes: bytes.length }).path
      ).toBe(entry.path);
      expect(
        verifyObjectAgainst(manifest, entry.sha256, {
          sha256: catalogSha256(bytes),
          bytes: bytes.length,
        }).path
      ).toBe(entry.path);
    });

    it('refuses a size mismatch', () => {
      expect(
        codeOf(() => verifyObject(manifest, { sha256: entry.sha256, bytes: bytes.length + 1 }))
      ).toBe('object-size');
    });

    it('refuses a sha256 mismatch', () => {
      const tampered = Buffer.from(bytes);
      tampered[0] ^= 1;
      expect(
        codeOf(() =>
          verifyObjectAgainst(manifest, entry.sha256, {
            sha256: catalogSha256(tampered),
            bytes: tampered.length,
          })
        )
      ).toBe('object-sha256');
      expect(
        codeOf(() =>
          verifyObject(manifest, { sha256: catalogSha256(tampered), bytes: tampered.length })
        )
      ).toBe('object-sha256');
    });
  });

  it('refuses a manifest with an unknown or missing field', () => {
    const obj = JSON.parse(read('manifest.json').toString()) as Record<string, unknown>;
    obj.extra = 1;
    const raw = Buffer.from(JSON.stringify(obj));
    // Shape is checked after the signature, so a shape fault needs the signed bytes: use parseManifest directly.
    return import('../catalog.js').then(({ parseManifest }) => {
      expect(codeOf(() => parseManifest(raw))).toBe('bad-shape');
      delete obj.extra;
      delete obj.models;
      expect(codeOf(() => parseManifest(Buffer.from(JSON.stringify(obj))))).toBe('bad-shape');
    });
  });
});
