import { describe, expect, expectTypeOf, it } from 'vitest';
import { type PqKeyUsage, pqSubtle, supportsPq } from '../pq-subtle.js';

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

  // The `expectTypeOf` lines run at compile time only: vitest executes them as no-ops, and
  // `tsc --noEmit -p packages/shared/tsconfig.test.json` (check:types) fails them when PqKeyUsage is
  // widened back to `string`, which is the regression this guards (a misspelled usage was assignable then).
  it('accepts the standard and ML-KEM usages and rejects a misspelling at compile time', () => {
    const usages = ['deriveBits', 'encapsulateKey', 'decapsulateBits'] satisfies PqKeyUsage[];
    expect(usages).toHaveLength(3);
    expectTypeOf<'encapsulate'>().not.toExtend<PqKeyUsage>();
    expectTypeOf<'encapsulateBits' | 'decapsulateKey' | 'deriveKey'>().toExtend<PqKeyUsage>();
    expectTypeOf<string>().not.toExtend<PqKeyUsage>();
    expectTypeOf<PqKeyUsage>().not.toEqualTypeOf<string>();
  });
});
