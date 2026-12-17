/**
 * The secret-blind step digest (PLAN-cli-approval-tap AP15): the digest commits to each param and positional
 * through its own value hash, so a party holding a value only in its hashed form computes the same digest as the
 * party holding the raw value, and nothing about the raw value is needed to recompute it.
 */
import { describe, expect, it } from 'vitest';
import { canonicalize } from '../../config-crypto/canonical.js';
import {
  blindStep,
  deriveStepKey,
  HASHED_VALUE_KEY,
  hashedStepDigest,
  hashStep,
  hashStepValue,
  isHashedStepValue,
  keyedStepDigest,
  keyedValueHash,
  RawStepValueError,
  STEP_VALUE_LABEL,
  stepDigest,
  stepValueHash,
} from '../step-digest.js';

/** The pinned digest of `{pathKey: 'repo up', params: {mount: true}, positionals: {ref: 'mail:fix'}}`. */
const STEP_VECTOR = 'a11170988aa70a8acd56358c7d4db7f71f72e2336b882dadcc1754c6354509ae';

const ROTATE = {
  pathKey: 'config field rotate',
  params: { new: 'hunter2', pointer: '/db/password' },
  positionals: {},
};

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

describe('stepDigest (AP15)', () => {
  it('pins the vector the account recipe grants and the fix plans share', async () => {
    expect(
      await stepDigest({
        pathKey: 'repo up',
        params: { mount: true },
        positionals: { ref: 'mail:fix' },
      })
    ).toBe(STEP_VECTOR);
  });

  it('is SHA-256 of the canonical step with every value replaced by its domain-separated value hash', async () => {
    const domain = new TextEncoder().encode('rediacc-step-value-v1\0');
    const valueHash = (v: unknown) => {
      const body = canonicalize(v);
      const bytes = new Uint8Array(domain.length + body.length);
      bytes.set(domain, 0);
      bytes.set(body, domain.length);
      return sha256Hex(bytes);
    };
    expect(await stepValueHash('hunter2')).toBe(await valueHash('hunter2'));
    expect(await stepValueHash('hunter2')).not.toBe(await sha256Hex(canonicalize('hunter2')));
    const expected = await sha256Hex(
      canonicalize({
        pathKey: ROTATE.pathKey,
        params: { new: await valueHash('hunter2'), pointer: await valueHash('/db/password') },
        positionals: {},
      })
    );
    expect(await stepDigest(ROTATE)).toBe(expected);
  });

  it('a step holding a value only in its hashed form digests the same as the raw step', async () => {
    const hashed = { ...ROTATE, params: { ...ROTATE.params, new: await hashStepValue('hunter2') } };
    expect(JSON.stringify(hashed)).not.toContain('hunter2');
    expect(await stepDigest(hashed)).toBe(await stepDigest(ROTATE));
    // The hash of another value does not.
    const other = { ...ROTATE, params: { ...ROTATE.params, new: await hashStepValue('hunter3') } };
    expect(await stepDigest(other)).not.toBe(await stepDigest(ROTATE));
  });

  it('blindStep hashes exactly the values it is asked to and keeps the digest', async () => {
    const blind = await blindStep(ROTATE, (where, key) => where === 'params' && key === 'new');
    expect(blind.params?.new).toEqual(await hashStepValue('hunter2'));
    expect(blind.params?.pointer).toBe('/db/password');
    expect(JSON.stringify(blind)).not.toContain('hunter2');
    expect(await stepDigest(blind)).toBe(await stepDigest(ROTATE));
    // A value already hashed is not hashed twice.
    const twice = await blindStep(blind, () => true);
    expect(twice.params?.new).toEqual(blind.params?.new);
    expect(await stepDigest(twice)).toBe(await stepDigest(ROTATE));
  });

  it('key order never changes it; another target, another value or an extra flag always does', async () => {
    const a = await stepDigest({ pathKey: 'repo up', params: { mount: true, x: 1 } });
    const b = await stepDigest({ pathKey: 'repo up', params: { x: 1, mount: true } });
    expect(a).toBe(b);
    expect(await stepDigest({ pathKey: 'repo up', params: { mount: true } })).not.toBe(a);
    expect(await stepDigest({ pathKey: 'repo up', params: { mount: true, x: 2 } })).not.toBe(a);
    expect(await stepDigest({ pathKey: 'repo down', params: { mount: true, x: 1 } })).not.toBe(a);
    // The same value under a param and under a positional digests apart.
    expect(await stepDigest({ pathKey: 'repo up', params: { ref: 'a' } })).not.toBe(
      await stepDigest({ pathKey: 'repo up', positionals: { ref: 'a' } })
    );
  });

  it('an absent record digests as {}, an undefined entry as absent, and an array never as the record', async () => {
    expect(await stepDigest({ pathKey: 'repo up' })).toBe(
      await stepDigest({ pathKey: 'repo up', params: {}, positionals: {} })
    );
    expect(await stepDigest({ pathKey: 'repo up', params: { mount: undefined } })).toBe(
      await stepDigest({ pathKey: 'repo up' })
    );
    expect(
      await stepDigest({
        pathKey: 'repo up',
        params: { mount: true },
        positionals: ['mail:fix'] as unknown as Record<string, unknown>,
      })
    ).not.toBe(STEP_VECTOR);
    // null and false stay distinct from absent.
    expect(await stepDigest({ pathKey: 'repo up', params: { mount: null } })).not.toBe(
      await stepDigest({ pathKey: 'repo up' })
    );
    expect(await stepDigest({ pathKey: 'repo up', params: { mount: false } })).not.toBe(
      await stepDigest({ pathKey: 'repo up', params: { mount: null } })
    );
  });

  it('only the exact one-key form with 64 lowercase hex digits is a hashed value', async () => {
    const h = await hashStepValue('x');
    expect(isHashedStepValue(h)).toBe(true);
    expect(isHashedStepValue({ ...h, extra: 1 })).toBe(false);
    expect(isHashedStepValue({ [HASHED_VALUE_KEY]: h[HASHED_VALUE_KEY].toUpperCase() })).toBe(
      false
    );
    expect(isHashedStepValue({ [HASHED_VALUE_KEY]: 'ab' })).toBe(false);
    expect(isHashedStepValue([h[HASHED_VALUE_KEY]])).toBe(false);
    expect(isHashedStepValue(h[HASHED_VALUE_KEY])).toBe(false);
    // A malformed hashed form is an ordinary object value and digests as one.
    const bad = { [HASHED_VALUE_KEY]: 'ab' };
    expect(await stepValueHash(bad)).not.toBe('ab');
  });

  it('answers an uncanonicalizable value as a rejected promise, never a synchronous throw', async () => {
    let returned: Promise<string> | undefined;
    expect(() => {
      returned = stepValueHash(Number.NaN);
    }).not.toThrow();
    await expect(returned).rejects.toThrow('non-finite');
  });
});

describe('the keyed step digest (AP17, R7)', () => {
  const KEY = { key: new Uint8Array(32).fill(3), configId: 'cfg-1', configKeyVersion: 1 };
  const OTHER = { key: new Uint8Array(32).fill(4), configId: 'cfg-1', configKeyVersion: 1 };

  async function hmacHex(key: Uint8Array, body: Uint8Array): Promise<string> {
    const mac = await crypto.subtle.importKey(
      'raw',
      key as Uint8Array<ArrayBuffer>,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', mac, body as Uint8Array<ArrayBuffer>);
    return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  it('the value hash is HMAC-SHA256 over the label, a NUL and the canonical value', async () => {
    const domain = new TextEncoder().encode(`${STEP_VALUE_LABEL}\0`);
    const body = canonicalize('hunter2');
    const bytes = new Uint8Array(domain.length + body.length);
    bytes.set(domain, 0);
    bytes.set(body, domain.length);
    expect(await keyedValueHash('hunter2', KEY)).toBe(await hmacHex(KEY.key, bytes));
    expect(await keyedValueHash('hunter2', KEY)).not.toBe(await stepValueHash('hunter2'));
  });

  it('two keys give two fingerprints for one weak secret, and a hashed value passes through', async () => {
    expect(await keyedValueHash('hunter2', KEY)).not.toBe(await keyedValueHash('hunter2', OTHER));
    const hashed = await hashStepValue('hunter2');
    expect(await keyedValueHash(hashed, KEY)).toBe(hashed[HASHED_VALUE_KEY]);
  });

  it('the step key is HKDF of the content key under the fixed label, so it follows a rotation', async () => {
    const a = await deriveStepKey(new Uint8Array(32).fill(1));
    const b = await deriveStepKey(new Uint8Array(32).fill(2));
    expect(a).toHaveLength(32);
    expect(await deriveStepKey(new Uint8Array(32).fill(1))).toEqual(a);
    expect(a).not.toEqual(b);
  });

  it('a holder of the key and a holder of the hashed step compute the one digest', async () => {
    const hashed = await hashStep(ROTATE, KEY);
    expect(JSON.stringify(hashed)).not.toContain('hunter2');
    expect(Object.keys(hashed.params ?? {}).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'new',
      'pointer',
    ]);
    expect(await hashedStepDigest(hashed)).toBe(await keyedStepDigest(ROTATE, KEY));
    expect(await keyedStepDigest(ROTATE, OTHER)).not.toBe(await keyedStepDigest(ROTATE, KEY));
  });

  it('refuses a raw value instead of hashing it unkeyed', async () => {
    await expect(hashedStepDigest(ROTATE)).rejects.toBeInstanceOf(RawStepValueError);
    // The pre-AP17 digest of a raw step is not the keyed digest.
    expect(await stepDigest(ROTATE)).not.toBe(await keyedStepDigest(ROTATE, KEY));
  });

  it('names the config and key version, so a rotated version refuses the old digest', async () => {
    const hashed = await hashStep(ROTATE, KEY);
    expect(hashed.keyRef).toEqual({ configId: 'cfg-1', configKeyVersion: 1 });
    const rotated = { ...KEY, configKeyVersion: 2 };
    expect(await keyedStepDigest(ROTATE, rotated)).not.toBe(await keyedStepDigest(ROTATE, KEY));
    const otherConfig = { ...KEY, configId: 'cfg-2' };
    expect(await keyedStepDigest(ROTATE, otherConfig)).not.toBe(await keyedStepDigest(ROTATE, KEY));
    const { keyRef: _dropped, ...unnamed } = hashed;
    await expect(hashedStepDigest(unnamed)).rejects.toBeInstanceOf(RawStepValueError);
  });

  it('an unset flag (undefined, null, false) digests as absent', async () => {
    const base = { pathKey: 'repo up', params: { mount: true }, positionals: {} };
    const unset = { ...base, params: { mount: true, a: null, b: false, c: undefined } };
    expect(await keyedStepDigest(unset, KEY)).toBe(await keyedStepDigest(base, KEY));
  });
});
