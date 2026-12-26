/**
 * ML-DSA-65 spool batches (PLAN-post-quantum S6, context `rediacc/audit-spool/v1`), as renet's
 * spool.Encode writes them under an ML-DSA key: the header carries `key_id` last, the signature is
 * 3309 bytes, and the key id in the header must name the verifying key. Ed25519 batches (no
 * `key_id`, 64-byte signature, 32-byte key) keep verifying beside them.
 */
import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  generateMldsaSeed,
  importMldsaSeed,
  type MldsaSigningKey,
  mldsaSign,
} from '../../config-crypto/mldsa65.js';
import {
  type BatchHeader,
  decodeHeader,
  encodeHeader,
  importSpoolPublicKey,
  verifyBatch,
  verifyHeaderSignature,
} from '../batch.js';

const SEED = generateMldsaSeed();
const OTHER_SEED = generateMldsaSeed();

function header(keyId?: string): BatchHeader {
  return {
    schema: 1,
    machine_id: 'machine-1',
    seq: 0,
    prev_hash: 'genesis',
    cut_at: '2026-12-18T10:00:00Z',
    level: 'off',
    sections: [],
    ...(keyId === undefined ? {} : { key_id: keyId }),
  };
}

function rawPublic(key: MldsaSigningKey): Uint8Array {
  return new Uint8Array(Buffer.from(key.publicKeyBase64, 'base64'));
}

describe('ML-DSA-65 spool batch headers', () => {
  it('encodes key_id last, as Go writes it, and decodes it back', async () => {
    const key = await importMldsaSeed(SEED);
    const bytes = encodeHeader(header(key.keyId));
    const text = new TextDecoder().decode(bytes);
    expect(text.endsWith(`"sections":[],"key_id":"${key.keyId}"}`)).toBe(true);
    const decoded = decodeHeader(bytes);
    expect(decoded.ok && decoded.header.key_id).toBe(key.keyId);
  });

  it('verifies a batch signed under the audit-spool context with the header naming the key', async () => {
    const key = await importMldsaSeed(SEED);
    const bytes = encodeHeader(header(key.keyId));
    const signature = await mldsaSign('auditSpool', key, bytes);
    expect(signature.length).toBe(3309);
    const publicKey = await importSpoolPublicKey(rawPublic(key));
    expect(await verifyHeaderSignature(publicKey, bytes, signature)).toBe(true);
    const verdict = await verifyBatch({
      headerBytes: bytes,
      signature,
      publicKey,
      sections: new Map(),
    });
    expect(verdict.ok).toBe(true);
    expect(verdict.signature).toBe('valid');
  });

  it('refuses a header that names another key id, or none', async () => {
    const key = await importMldsaSeed(SEED);
    const other = await importMldsaSeed(OTHER_SEED);
    const publicKey = await importSpoolPublicKey(rawPublic(key));
    for (const keyId of [other.keyId, undefined]) {
      const bytes = encodeHeader(header(keyId));
      const signature = await mldsaSign('auditSpool', key, bytes);
      expect(await verifyHeaderSignature(publicKey, bytes, signature)).toBe(false);
    }
  });

  it('refuses a signature made under another purpose', async () => {
    const key = await importMldsaSeed(SEED);
    const bytes = encodeHeader(header(key.keyId));
    const signature = await mldsaSign('report', key, bytes);
    const publicKey = await importSpoolPublicKey(rawPublic(key));
    expect(await verifyHeaderSignature(publicKey, bytes, signature)).toBe(false);
  });

  it('keeps an Ed25519 batch verifying, and refuses it a foreign key_id', async () => {
    const pair = generateKeyPairSync('ed25519');
    const raw = new Uint8Array(pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(12));
    const publicKey = await importSpoolPublicKey(raw);
    const plain = encodeHeader(header());
    expect(
      await verifyHeaderSignature(
        publicKey,
        plain,
        new Uint8Array(sign(null, plain, pair.privateKey))
      )
    ).toBe(true);
    const named = encodeHeader(header('0123456789abcdef'));
    expect(
      await verifyHeaderSignature(
        publicKey,
        named,
        new Uint8Array(sign(null, named, pair.privateKey))
      )
    ).toBe(false);
  });

  it('refuses an Ed25519 header whose key_id is no string, and a key whose id cannot be derived', async () => {
    const pair = generateKeyPairSync('ed25519');
    const raw = new Uint8Array(pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(12));
    const publicKey = await importSpoolPublicKey(raw);
    const bytes = new TextEncoder().encode(JSON.stringify({ ...header(), key_id: 5 }));
    const signature = new Uint8Array(sign(null, bytes, pair.privateKey));
    expect(await verifyHeaderSignature(publicKey, bytes, signature)).toBe(false);
    // A key never recorded at import and not extractable: exportKey throws, the check answers false.
    const unrecorded = await crypto.subtle.importKey('raw', raw, { name: 'Ed25519' }, false, [
      'verify',
    ]);
    const named = encodeHeader(header('0123456789abcdef'));
    expect(
      await verifyHeaderSignature(
        unrecorded,
        named,
        new Uint8Array(sign(null, named, pair.privateKey))
      )
    ).toBe(false);
  });

  it('refuses a key of neither length', async () => {
    await expect(importSpoolPublicKey(new Uint8Array(44))).rejects.toThrow(/public key/);
  });
});
