import { describe, expect, it } from 'vitest';
import {
  generateMldsaSeed,
  importMldsaSeed,
  MLDSA65_SIGNATURE_BYTES,
  mldsaSign,
} from '../../config-crypto/mldsa65.js';
import {
  clearPublicKeys,
  importPublicKey,
  signPayloadMldsa,
  verifySignedPayload,
} from '../crypto.js';

/** PLAN-post-quantum.md S6, box PQ2: one FIPS 204 context per purpose, so a blob signed for one purpose never verifies as another. */
describe('ML-DSA-65 blobs are bound to their purpose', () => {
  it('refuses a subscription blob verified as a repo licence, accepts it as a subscription', async () => {
    clearPublicKeys();
    const key = await importMldsaSeed(generateMldsaSeed());
    await importPublicKey(key.keyId, key.publicKeyBase64);
    const blob = await signPayloadMldsa('subscription', { a: 1 }, key);

    expect(blob.publicKeyId).toBe(key.keyId);
    expect(atob(blob.signature).length).toBe(MLDSA65_SIGNATURE_BYTES);
    expect(await verifySignedPayload('repoLicence', blob)).toBe(false);
    expect(await verifySignedPayload('subscription', blob)).toBe(true);
  });

  it('refuses a blob whose clear key id was swapped to another registered key', async () => {
    clearPublicKeys();
    const a = await importMldsaSeed(generateMldsaSeed());
    const b = await importMldsaSeed(generateMldsaSeed());
    await importPublicKey(a.keyId, a.publicKeyBase64);
    await importPublicKey(b.keyId, b.publicKeyBase64);
    const blob = await signPayloadMldsa('subscription', { a: 1 }, a);
    expect(await verifySignedPayload('subscription', { ...blob, publicKeyId: b.keyId })).toBe(
      false
    );
  });

  it('refuses to register an ML-DSA-65 key under an id that is not its own', async () => {
    clearPublicKeys();
    const a = await importMldsaSeed(generateMldsaSeed());
    const b = await importMldsaSeed(generateMldsaSeed());
    await expect(importPublicKey(b.keyId, a.publicKeyBase64)).rejects.toThrow(
      /ML-DSA-65 key id mismatch/
    );
    const blob = await signPayloadMldsa('subscription', { a: 1 }, a);
    expect(await verifySignedPayload('subscription', { ...blob, publicKeyId: b.keyId })).toBe(
      false
    );
  });

  it('refuses a tampered payload', async () => {
    clearPublicKeys();
    const key = await importMldsaSeed(generateMldsaSeed());
    await importPublicKey(key.keyId, key.publicKeyBase64);
    const blob = await signPayloadMldsa('subscription', { a: 1 }, key);
    const tampered = btoa(JSON.stringify({ a: 2, keyId: key.keyId }));
    expect(await verifySignedPayload('subscription', { ...blob, payload: tampered })).toBe(false);
  });

  it('carries the key id inside the signed payload and refuses a payload naming another key', async () => {
    clearPublicKeys();
    const key = await importMldsaSeed(generateMldsaSeed());
    await importPublicKey(key.keyId, key.publicKeyBase64);
    const blob = await signPayloadMldsa('subscription', { a: 1 }, key);
    expect(JSON.parse(atob(blob.payload))).toEqual({ a: 1, keyId: key.keyId });
    // A correct signature over a payload whose keyId names another key is still refused.
    const other = btoa(JSON.stringify({ a: 1, keyId: '0000000000000000' }));
    const resigned = await mldsaSign('subscription', key, new TextEncoder().encode(other));
    expect(
      await verifySignedPayload('subscription', {
        payload: other,
        signature: btoa(String.fromCharCode(...resigned)),
        publicKeyId: key.keyId,
      })
    ).toBe(false);
  });
});
