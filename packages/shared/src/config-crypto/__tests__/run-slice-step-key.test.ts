/**
 * The step key a run slice carries to the executor (PLAN-cli-approval-tap AP17): the fingerprint key the executor
 * recomputes a run's keyed step digest under, cut beside the leaf keys and parsed back whole.
 */
import { describe, expect, it } from 'vitest';
import { toBase64 } from '../aes.js';
import {
  parseRunSlice,
  type RunSlice,
  RunSliceError,
  runSliceStepKey,
  stepKeyOfSlice,
} from '../run-slice.js';

const KEY = { configId: 'cfg-1', configKeyVersion: 3, key: new Uint8Array(32).fill(7) };

function slice(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    v: 1,
    slice: { v: 1, storeId: 's', configId: 'cfg-1', teamId: null, configKeyVersion: 3, leaves: [] },
    baseVersion: 4,
    policy: [],
    expiresAt: 10,
    ...extra,
  };
}

describe('run slice step key (AP17)', () => {
  it('round-trips through the wire form and the parse', () => {
    const parsed = parseRunSlice(slice({ stepKey: runSliceStepKey(KEY) }));
    const back = stepKeyOfSlice(parsed);
    expect(back.configId).toBe('cfg-1');
    expect(back.configKeyVersion).toBe(3);
    expect(Array.from(back.key)).toEqual(Array.from(KEY.key));
  });

  it('refuses a slice that carries no step key where one is needed', () => {
    const parsed: RunSlice = parseRunSlice(slice());
    expect(parsed.stepKey).toBeUndefined();
    expect(() => stepKeyOfSlice(parsed)).toThrow(RunSliceError);
    expect(() => stepKeyOfSlice(undefined)).toThrow(RunSliceError);
  });

  it('refuses a malformed step key', () => {
    const bad = [
      { configId: '', configKeyVersion: 3, key: toBase64(KEY.key) },
      { configId: 'cfg-1', configKeyVersion: 1.5, key: toBase64(KEY.key) },
      { configId: 'cfg-1', configKeyVersion: 3, key: toBase64(new Uint8Array(16)) },
      // Another config, or another content-key version, than the slice's leaf keys were cut under.
      { configId: 'cfg-2', configKeyVersion: 3, key: toBase64(KEY.key) },
      { configId: 'cfg-1', configKeyVersion: 2, key: toBase64(KEY.key) },
      'nope',
    ];
    for (const stepKey of bad) {
      expect(() => parseRunSlice(slice({ stepKey }))).toThrow(RunSliceError);
    }
  });
});
