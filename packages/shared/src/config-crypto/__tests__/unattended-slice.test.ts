/**
 * Unattended slices (PLAN-config-unlock-security Design E6): sealed to one X25519 key, bound to
 * their id, org, kind, recipient and expiry, refused once expired. Every refusal sits beside a
 * control that opens with the same fixture.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { toBase64 } from '../aes.js';
import { generateCek } from '../cek.js';
import { generateConfigKey } from '../config-key.js';
import { cutSliceKeys } from '../leaf-keys.js';
import {
  type ExpectedUnattendedSlice,
  openSliceDescriptor,
  openUnattendedSlice,
  sealSliceDescriptor,
  sealUnattendedSlice,
  UnattendedSliceError,
  type UnattendedSlicePayload,
  unattendedScopeDigest,
} from '../unattended-slice.js';

const NOW = 1_800_000_000_000;

async function x25519(): Promise<{ spki: string; priv: CryptoKey }> {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, false, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  return { spki: toBase64(spki), priv: pair.privateKey };
}

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof UnattendedSliceError) return error.code;
    throw error;
  }
  return 'opened';
}

describe('sealUnattendedSlice / openUnattendedSlice', () => {
  let recipient: { spki: string; priv: CryptoKey };
  let payload: UnattendedSlicePayload;
  let sealed: string;
  let expected: ExpectedUnattendedSlice;

  beforeAll(async () => {
    recipient = await x25519();
    const binding = { storeId: 'store-1', configId: 'cfg-1', teamId: null, configKeyVersion: 2 };
    const slice = await cutSliceKeys(await generateConfigKey(), binding, [
      '/account',
      '/machines/prod',
      '/repositories/shop',
    ]);
    payload = {
      v: 1,
      sliceId: 'sl_0001',
      orgId: 'org-1',
      kind: 'window',
      scope: { machines: ['prod'], repos: ['shop'] },
      configs: [{ slice, baseVersion: 9, policy: [] }],
      expiresAt: NOW + 3_600_000,
      approvedBy: 'user-1',
    };
    sealed = await sealUnattendedSlice(payload, recipient.spki);
    expected = {
      sliceId: 'sl_0001',
      orgId: 'org-1',
      kind: 'window',
      recipientSpki: recipient.spki,
      expiresAt: payload.expiresAt,
      now: NOW,
    };
  });

  it('opens for its recipient with every leaf key (control)', async () => {
    const opened = await openUnattendedSlice(sealed, recipient.priv, expected);
    expect(opened).toEqual(payload);
    expect(opened.configs[0].slice.leaves.map((l) => l.pointer)).toEqual([
      '/account',
      '/machines/prod',
      '/repositories/shop',
    ]);
  });

  it('never carries the leaf keys in the clear', () => {
    for (const leaf of payload.configs[0].slice.leaves) expect(sealed).not.toContain(leaf.key);
  });

  it('refuses another recipient key (control: its own opens)', async () => {
    const other = await x25519();
    expect(await code(openUnattendedSlice(sealed, recipient.priv, expected))).toBe('opened');
    expect(
      await code(
        openUnattendedSlice(sealed, other.priv, { ...expected, recipientSpki: other.spki })
      )
    ).toBe('UNATTENDED_SLICE_WRONG_BINDING');
  });

  it('refuses a seal moved to another id, org or kind, or relabelled with a later expiry', async () => {
    for (const change of [
      { sliceId: 'sl_0002' },
      { orgId: 'org-2' },
      { kind: 'machine-key' as const },
      { expiresAt: payload.expiresAt + 86_400_000 },
    ]) {
      expect(
        await code(openUnattendedSlice(sealed, recipient.priv, { ...expected, ...change }))
      ).toBe('UNATTENDED_SLICE_WRONG_BINDING');
    }
  });

  it('refuses an expired slice (control: one millisecond before its expiry opens)', async () => {
    expect(
      await code(
        openUnattendedSlice(sealed, recipient.priv, { ...expected, now: payload.expiresAt })
      )
    ).toBe('opened');
    expect(
      await code(
        openUnattendedSlice(sealed, recipient.priv, { ...expected, now: payload.expiresAt + 1 })
      )
    ).toBe('UNATTENDED_SLICE_EXPIRED');
  });

  it('refuses a text that is not a sealed blob', async () => {
    expect(await code(openUnattendedSlice('not json', recipient.priv, expected))).toBe(
      'UNATTENDED_SLICE_MALFORMED'
    );
  });
});

describe('unattendedScopeDigest', () => {
  it('is order-free and duplicate-free, and changes with the approved set', async () => {
    const a = await unattendedScopeDigest({ machines: ['b', 'a'], repos: ['x'] });
    const b = await unattendedScopeDigest({ machines: ['a', 'b', 'a'], repos: ['x'] });
    const c = await unattendedScopeDigest({ machines: ['a', 'b', 'c'], repos: ['x'] });
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });
});

describe('the descriptor', () => {
  it('opens under the same CEK, slice and org only (control: the sealing triple opens)', async () => {
    const cek = await generateCek();
    const ref = { sliceId: 'sl_0001', orgId: 'org-1' };
    const sealed = await sealSliceDescriptor(cek, ref, { machines: ['b', 'a'], repos: [] });
    expect(await openSliceDescriptor(cek, ref, sealed)).toEqual({
      machines: ['a', 'b'],
      repos: [],
    });
    await expect(
      openSliceDescriptor(cek, { ...ref, sliceId: 'sl_0002' }, sealed)
    ).rejects.toThrow();
    await expect(openSliceDescriptor(cek, { ...ref, orgId: 'org-2' }, sealed)).rejects.toThrow();
    await expect(openSliceDescriptor(await generateCek(), ref, sealed)).rejects.toThrow();
  });
});
