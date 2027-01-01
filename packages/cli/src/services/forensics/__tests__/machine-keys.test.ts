/**
 * Spool keys an evidence check accepts (PLAN-post-quantum S6): raw Ed25519 (64 hex characters) and
 * raw ML-DSA-65 (3904), from `--machine-key` and from the server's pinned list alike.
 */
import { describe, expect, it } from 'vitest';
import { machineKeyMap, parseMachineKeys } from '../evidence.js';

const ED = 'ab'.repeat(32);
const PQ = 'cd'.repeat(1952);

describe('machine spool keys', () => {
  it('accepts an ML-DSA-65 key beside an Ed25519 key', () => {
    expect(parseMachineKeys([`m1=${ED}`, `m2=${PQ}`])).toEqual(
      new Map([
        ['m1', ED],
        ['m2', PQ],
      ])
    );
    expect(
      machineKeyMap([
        { machineId: 'm1', publicKey: ED },
        { machineId: 'm2', publicKey: PQ },
      ])
    ).toEqual(
      new Map([
        ['m1', ED],
        ['m2', PQ],
      ])
    );
  });

  it('refuses a key of any other length', () => {
    expect(() => parseMachineKeys([`m1=${'ab'.repeat(44)}`])).toThrow();
    expect(machineKeyMap([{ machineId: 'm1', publicKey: 'ab'.repeat(44) }]).size).toBe(0);
  });
});
