import { describe, expect, it } from 'vitest';
import { pqSubtle, supportsPq } from '../pq-subtle.js';

describe('pq-subtle shim', () => {
  it('types the ML-KEM methods on the runtime SubtleCrypto', () => {
    const subtle = pqSubtle();
    for (const name of [
      'encapsulateBits',
      'decapsulateBits',
      'encapsulateKey',
      'decapsulateKey',
      'getPublicKey',
    ]) {
      expect(name in subtle).toBe(true);
    }
  });

  it('reports ML-KEM-768 support on Node 24.7 and later', () => {
    expect(supportsPq('ML-KEM-768')).toBe(true);
  });

  it('reports false for an algorithm the runtime does not know', () => {
    expect(supportsPq('ML-KEM-9999')).toBe(false);
  });
});
