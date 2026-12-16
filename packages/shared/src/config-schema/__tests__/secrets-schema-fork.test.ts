/**
 * The per-key fork policy (PLAN-fu-secrets FK4, ruling F8'): `none` by default, `placeholder` and `test-value` opt in.
 */

import { describe, expect, it } from 'vitest';
import {
  FORK_PLACEHOLDER_PREFIX,
  forkSecrets,
  SecretEntrySchema,
  secretForkPolicy,
} from '../secrets-schema.js';

describe('secret fork policy', () => {
  it('defaults to none when the entry carries no policy', () => {
    const entry = SecretEntrySchema.parse({ mode: 'env', value: 'hunter2' });
    expect(secretForkPolicy(entry)).toBe('none');
    expect('fork' in entry).toBe(false);
  });

  it('accepts only none, placeholder and test-value', () => {
    for (const fork of ['none', 'placeholder', 'test-value']) {
      const entry = fork === 'test-value' ? { testValue: 'tv' } : {};
      expect(SecretEntrySchema.safeParse({ mode: 'env', value: 'v', fork, ...entry }).success).toBe(
        true
      );
    }
    expect(SecretEntrySchema.safeParse({ mode: 'env', value: 'v', fork: 'copy' }).success).toBe(
      false
    );
  });

  it('refuses test-value without a test value, and ignores a test value under another policy', () => {
    expect(
      SecretEntrySchema.safeParse({ mode: 'env', value: 'v', fork: 'test-value' }).success
    ).toBe(false);
    const other = { mode: 'env', value: 'v', fork: 'none', testValue: 'tv' };
    expect(SecretEntrySchema.safeParse(other).success).toBe(true);
    expect(forkSecrets({ K: { ...other, fork: 'none' as const } })).toBeUndefined();
  });

  it('never copies the parent value into a fork, whatever the policy', () => {
    const parent = {
      PLAIN: { mode: 'env' as const, value: 'parent-plain' },
      NONE: {
        mode: 'env' as const,
        value: 'parent-none',
        fork: 'none' as const,
      },
      PH: {
        mode: 'file' as const,
        value: 'parent-ph',
        fork: 'placeholder' as const,
      },
      TV: {
        mode: 'env' as const,
        value: 'parent-tv',
        fork: 'test-value' as const,
        testValue: 'fake-tv',
      },
    };
    const fork = forkSecrets(parent);
    expect(fork).toEqual({
      PH: { mode: 'file', value: `${FORK_PLACEHOLDER_PREFIX}PH` },
      TV: { mode: 'env', value: 'fake-tv' },
    });
    expect(JSON.stringify(fork)).not.toMatch(/parent-/);
  });

  it('gives a fork of keys that are all none no secrets at all', () => {
    expect(forkSecrets({ A: { mode: 'env', value: 'a' } })).toBeUndefined();
    expect(forkSecrets(undefined)).toBeUndefined();
  });
});
