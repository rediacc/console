/**
 * The keyed step digest (PLAN-cli-approval-tap AP17, R7): each param and positional commits through its keyed value
 * hash under the config's step key, so a holder of the hashed step computes the same digest as a holder of the raw
 * step and the key, and a party without the key (the account server) cannot confirm a guess at a weak value.
 */
import { describe, expect, it } from 'vitest';
import { canonicalize } from '../../config-crypto/canonical.js';
import {
  deriveStepKey,
  HASHED_VALUE_KEY,
  hashedStepDigest,
  hashStep,
  isHashedStepValue,
  keyedStepDigest,
  keyedValueHash,
  RawStepValueError,
  STEP_VALUE_LABEL,
} from '../step-digest.js';

const ROTATE = {
  pathKey: 'config field rotate',
  params: { new: 'hunter2', pointer: '/db/password' },
  positionals: {},
};

const STEP_KEY = { key: new Uint8Array(32).fill(5), configId: 'cfg-0', configKeyVersion: 1 };

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The unkeyed, domain-separated SHA-256 of a value: what a party without the step key can compute. */
function plainValueHash(value: unknown): Promise<string> {
  const domain = new TextEncoder().encode(`${STEP_VALUE_LABEL}\0`);
  const body = canonicalize(value);
  const bytes = new Uint8Array(domain.length + body.length);
  bytes.set(domain, 0);
  bytes.set(body, domain.length);
  return sha256Hex(bytes);
}

describe('the keyed step digest: shape', () => {
  const digest = (step: Parameters<typeof keyedStepDigest>[0]) => keyedStepDigest(step, STEP_KEY);

  it('key order never changes it; another target, another value or an extra flag always does', async () => {
    const a = await digest({ pathKey: 'repo up', params: { mount: true, x: 1 } });
    const b = await digest({ pathKey: 'repo up', params: { x: 1, mount: true } });
    expect(a).toBe(b);
    expect(await digest({ pathKey: 'repo up', params: { mount: true } })).not.toBe(a);
    expect(await digest({ pathKey: 'repo up', params: { mount: true, x: 2 } })).not.toBe(a);
    expect(await digest({ pathKey: 'repo down', params: { mount: true, x: 1 } })).not.toBe(a);
    // The same value under a param and under a positional digests apart.
    expect(await digest({ pathKey: 'repo up', params: { ref: 'a' } })).not.toBe(
      await digest({ pathKey: 'repo up', positionals: { ref: 'a' } })
    );
  });

  it('an absent record digests as {}', async () => {
    expect(await digest({ pathKey: 'repo up' })).toBe(
      await digest({ pathKey: 'repo up', params: {}, positionals: {} })
    );
  });

  it('a value already in its hashed form is kept, not hashed twice, and keeps the digest', async () => {
    const once = await hashStep(ROTATE, STEP_KEY);
    const twice = await hashStep(once, STEP_KEY);
    expect(twice.params).toEqual(once.params);
    expect(await hashedStepDigest(twice)).toBe(await keyedStepDigest(ROTATE, STEP_KEY));
  });

  it('only the exact one-key form with 64 lowercase hex digits is a hashed value', async () => {
    const h = { [HASHED_VALUE_KEY]: await keyedValueHash('x', STEP_KEY) };
    expect(isHashedStepValue(h)).toBe(true);
    expect(isHashedStepValue({ ...h, extra: 1 })).toBe(false);
    expect(isHashedStepValue({ [HASHED_VALUE_KEY]: h[HASHED_VALUE_KEY].toUpperCase() })).toBe(
      false
    );
    expect(isHashedStepValue({ [HASHED_VALUE_KEY]: 'ab' })).toBe(false);
    expect(isHashedStepValue([h[HASHED_VALUE_KEY]])).toBe(false);
    expect(isHashedStepValue(h[HASHED_VALUE_KEY])).toBe(false);
    // A malformed hashed form is an ordinary object value and is hashed as one.
    const bad = { [HASHED_VALUE_KEY]: 'ab' };
    expect(await keyedValueHash(bad, STEP_KEY)).not.toBe('ab');
  });

  it('answers an uncanonicalizable value as a rejected promise, never a synchronous throw', async () => {
    let returned: Promise<string> | undefined;
    expect(() => {
      returned = digest({ pathKey: 'repo up', params: { x: Number.NaN } });
    }).not.toThrow();
    await expect(returned).rejects.toThrow('non-finite');
  });
});

describe('the keyed step digest: what the account server can and cannot do', () => {
  it("a dictionary guess over the server-held fingerprints with the server's own data yields no match", async () => {
    // The server holds the hashed step and its digest; it lacks the step key.
    const held = await hashStep(ROTATE, STEP_KEY);
    const heldDigest = await hashedStepDigest(held);
    const heldHash = (held.params?.new as Record<string, string>)[HASHED_VALUE_KEY];
    const dictionary = ['password', '123456', 'hunter1', 'hunter2', 'hunter3', 'letmein'];
    for (const guess of dictionary) {
      expect(await plainValueHash(guess), guess).not.toBe(heldHash);
      const guessed = {
        ...held,
        params: { ...held.params, new: { [HASHED_VALUE_KEY]: await plainValueHash(guess) } },
      };
      expect(await hashedStepDigest(guessed), guess).not.toBe(heldDigest);
    }
    // Control: a holder of the step key confirms the right value.
    expect(await keyedValueHash('hunter2', STEP_KEY)).toBe(heldHash);
  });

  it('a plain-hash digest, every value hashed without the key, is not the keyed digest', async () => {
    const plain = {
      pathKey: ROTATE.pathKey,
      params: {
        new: { [HASHED_VALUE_KEY]: await plainValueHash('hunter2') },
        pointer: { [HASHED_VALUE_KEY]: await plainValueHash('/db/password') },
      },
      positionals: {},
      keyRef: { configId: STEP_KEY.configId, configKeyVersion: STEP_KEY.configKeyVersion },
    };
    expect(await hashedStepDigest(plain)).not.toBe(await keyedStepDigest(ROTATE, STEP_KEY));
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
    expect(await keyedValueHash('hunter2', KEY)).not.toBe(await plainValueHash('hunter2'));
  });

  it('two keys give two fingerprints for one weak secret, and a hashed value passes through', async () => {
    expect(await keyedValueHash('hunter2', KEY)).not.toBe(await keyedValueHash('hunter2', OTHER));
    const hashed = { [HASHED_VALUE_KEY]: await keyedValueHash('hunter2', OTHER) };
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
  });

  it('names the config and key version, so a rotated version refuses the old digest', async () => {
    const hashed = await hashStep(ROTATE, KEY);
    expect(hashed.keyRef).toEqual({ configId: 'cfg-1', configKeyVersion: 1 });
    const rotated = { ...KEY, configKeyVersion: 2 };
    expect(await keyedStepDigest(ROTATE, rotated)).not.toBe(await keyedStepDigest(ROTATE, KEY));
    const otherConfig = { ...KEY, configId: 'cfg-2' };
    expect(await keyedStepDigest(ROTATE, otherConfig)).not.toBe(await keyedStepDigest(ROTATE, KEY));
    const { keyRef, ...unnamed } = hashed;
    expect(keyRef).toBeDefined();
    await expect(hashedStepDigest(unnamed)).rejects.toBeInstanceOf(RawStepValueError);
  });

  it('an unset flag (undefined, null, false) digests as absent', async () => {
    const base = { pathKey: 'repo up', params: { mount: true }, positionals: {} };
    const unset = { ...base, params: { mount: true, a: null, b: false, c: undefined } };
    expect(await keyedStepDigest(unset, KEY)).toBe(await keyedStepDigest(base, KEY));
  });
});
