import { describe, expect, it } from 'vitest';
import { type PqKeyUsage, pqSubtle, supportsPq } from '../pq-subtle.js';

// tsc checks this file: a misspelled usage must not be assignable (it was while PqKeyUsage was `string`).
type MisspellingRejected = 'encapsulate' extends PqKeyUsage ? never : true;
const misspellingRejected: MisspellingRejected = true;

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

  it('accepts the standard and ML-KEM usages and rejects a misspelling at compile time', () => {
    const usages = ['deriveBits', 'encapsulateKey', 'decapsulateBits'] satisfies PqKeyUsage[];
    expect(usages).toHaveLength(3);
    expect(misspellingRejected).toBe(true);
  });
});
