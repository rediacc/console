/**
 * Envelope v5 leaves and slices (PLAN-config-unlock-security Design E4-E5): a slice opens only its
 * leaves, a leaf key opens no sibling, and the manifest refuses a blob that drops, adds or swaps a
 * leaf.
 */

import { describe, expect, it } from 'vitest';
import {
  ConfigIntegrityError,
  cutSliceKeys,
  deriveLeafKeyBytes,
  generateAesKey,
  generateCek,
  generateConfigKey,
  importAesKey,
  joinLeaves,
  leafPointer,
  leafSegments,
  parseSliceKeys,
  type SliceKeys,
  SliceMismatchError,
  selectiveDecrypt,
  selectiveDecryptSlice,
  selectiveEncrypt,
  splitLeaves,
  toBase64,
} from '../index.js';
import type { EncryptedConfigPayload, FullConfig } from '../types.js';

const STORE = 'store-leaf';
const CONFIG = '550e8400-e29b-41d4-a716-4466554400c5';
const BINDING = { storeId: STORE, configId: CONFIG, teamId: 'team-1' };

const config: FullConfig = {
  envelopeVersion: 5,
  id: CONFIG,
  version: 3,
  sdkEpoch: 77,
  teamId: 'team-1',
  commitments: { alg: 'HMAC-SHA256', fckSalt: '', fields: {} },
  machines: { prod: { ip: '10.0.0.1' }, 'a/b~c': { ip: '10.0.0.9' } },
  repositories: { shop: { placement: { machine: 'prod' } } },
  ssh: { privateKey: 'PRIVATE', publicKey: 'ssh-ed25519 AAA' },
  deletedRepositories: [{ name: 'old' }],
  datastores: {},
};

async function sealed() {
  const sdkKey = await generateAesKey();
  const cek = await generateCek();
  const configKey = { key: await generateConfigKey(), version: 2, cekGeneration: 1 };
  const payload = await selectiveEncrypt(config, sdkKey, cek, {
    storeId: STORE,
    sdkEpoch: config.sdkEpoch,
    commitEntries: [],
    configKey,
  });
  return { sdkKey, cek, configKey, payload };
}

const keyBinding = { ...BINDING, configKeyVersion: 2 };

describe('leaf split', () => {
  it('splits object sections by child and keeps arrays, scalars and empty objects whole', () => {
    const leaves = splitLeaves({
      machines: { prod: 1, 'a/b~c': 2 },
      deletedRepositories: [1],
      datastores: {},
      cfDnsApiToken: 'tok',
    });
    expect(leaves.map((leaf) => leaf.pointer)).toEqual([
      '/cfDnsApiToken',
      '/datastores',
      '/deletedRepositories',
      '/machines/a~1b~0c',
      '/machines/prod',
    ]);
  });

  it('joins leaves back into the sections it split, escapes included', () => {
    const sections = {
      machines: { 'a/b~c': 2, prod: 1 },
      deletedRepositories: [1],
      datastores: {},
    };
    expect(joinLeaves(splitLeaves(sections))).toEqual(sections);
    expect(leafSegments(leafPointer('machines', 'a/b~c'))).toEqual(['machines', 'a/b~c']);
  });

  it('refuses a section carried both whole and by child', () => {
    expect(() =>
      joinLeaves([
        { pointer: '/machines', value: {} },
        { pointer: '/machines/prod', value: 1 },
      ])
    ).toThrow(ConfigIntegrityError);
  });
});

describe('leaf keys', () => {
  it('derive one key per pointer, bound to the config and the content-key version', async () => {
    const contentKey = await generateConfigKey();
    const a = toBase64(await deriveLeafKeyBytes(contentKey, keyBinding, '/machines/prod'));
    expect(toBase64(await deriveLeafKeyBytes(contentKey, keyBinding, '/machines/prod'))).toBe(a);
    for (const other of [
      deriveLeafKeyBytes(contentKey, keyBinding, '/machines/dev'),
      deriveLeafKeyBytes(contentKey, { ...keyBinding, configKeyVersion: 3 }, '/machines/prod'),
      deriveLeafKeyBytes(contentKey, { ...keyBinding, configId: 'other' }, '/machines/prod'),
      deriveLeafKeyBytes(contentKey, { ...keyBinding, teamId: null }, '/machines/prod'),
    ]) {
      expect(toBase64(await other)).not.toBe(a);
    }
  });

  it('pins the leaf key of fixed content-key bytes (a red test means stored leaves stop opening)', async () => {
    const contentKey = await importAesKey(new Uint8Array(32).fill(7));
    const raw = await deriveLeafKeyBytes(
      contentKey,
      { storeId: 's', configId: 'c', teamId: null, configKeyVersion: 1 },
      '/machines/prod'
    );
    expect(toBase64(raw)).toMatchInlineSnapshot(`"gJlWfU2InB0YiW3nK03WQx9Ptn2mUXRY+L+Do4NB/zg="`);
  });
});

describe('slices', () => {
  it('a slice opens only its leaves', async () => {
    const { sdkKey, configKey, payload } = await sealed();
    const slice = await cutSliceKeys(configKey.key, keyBinding, [
      '/machines/prod',
      '/repositories/shop',
    ]);
    expect(JSON.stringify(slice)).not.toContain('PRIVATE');
    const out = await selectiveDecryptSlice(payload, slice, sdkKey, BINDING);
    expect(out.machines).toEqual({ prod: { ip: '10.0.0.1' } });
    expect(out.repositories).toEqual({ shop: { placement: { machine: 'prod' } } });
    expect(out.ssh).toBeUndefined();
    expect(out.deletedRepositories).toBeUndefined();
  });

  it('a leaf key opens no sibling', async () => {
    const { sdkKey, configKey, payload } = await sealed();
    const slice = await cutSliceKeys(configKey.key, keyBinding, ['/machines/prod']);
    const siblingCut = await cutSliceKeys(configKey.key, keyBinding, ['/ssh/privateKey']);
    // The prod key presented under the private key's id and pointer: the sibling stays shut.
    const forged: SliceKeys = {
      ...slice,
      leaves: [{ ...siblingCut.leaves[0], key: slice.leaves[0].key }],
    };
    await expect(selectiveDecryptSlice(payload, forged, sdkKey, BINDING)).rejects.toBeInstanceOf(
      ConfigIntegrityError
    );
    // The right key under the wrong pointer: the leaf AAD names the pointer.
    const renamed: SliceKeys = {
      ...slice,
      leaves: [{ ...slice.leaves[0], pointer: '/ssh/privateKey' }],
    };
    await expect(selectiveDecryptSlice(payload, renamed, sdkKey, BINDING)).rejects.toBeInstanceOf(
      ConfigIntegrityError
    );
  });

  it('a slice for another config, team or content-key version is refused', async () => {
    const { sdkKey, configKey, payload } = await sealed();
    const slice = await cutSliceKeys(configKey.key, keyBinding, ['/machines/prod']);
    await expect(
      selectiveDecryptSlice(payload, { ...slice, teamId: 'team-2' }, sdkKey, BINDING)
    ).rejects.toBeInstanceOf(SliceMismatchError);
    const stale = await cutSliceKeys(configKey.key, { ...keyBinding, configKeyVersion: 1 }, [
      '/machines/prod',
    ]);
    await expect(selectiveDecryptSlice(payload, stale, sdkKey, BINDING)).rejects.toThrow(
      /content-key version 1/
    );
  });

  it('a slice leaf the blob does not carry is an integrity failure', async () => {
    const { sdkKey, configKey, payload } = await sealed();
    const slice = await cutSliceKeys(configKey.key, keyBinding, ['/machines/prod']);
    const blob = JSON.parse(payload.encryptedBlob) as { leaves: Record<string, string> };
    delete blob.leaves[slice.leaves[0].id];
    const dropped = { ...payload, encryptedBlob: JSON.stringify(blob) };
    await expect(selectiveDecryptSlice(dropped, slice, sdkKey, BINDING)).rejects.toBeInstanceOf(
      ConfigIntegrityError
    );
  });

  it('a slice never names the manifest, and parses only well-formed leaves', async () => {
    const contentKey = await generateConfigKey();
    await expect(cutSliceKeys(contentKey, keyBinding, ['#manifest'])).rejects.toThrow(
      /names leaves only/
    );
    const slice = await cutSliceKeys(contentKey, keyBinding, ['/ssh/publicKey']);
    expect(parseSliceKeys(JSON.parse(JSON.stringify(slice)))).toEqual(slice);
    expect(() =>
      parseSliceKeys({ ...slice, leaves: [{ pointer: '/x', id: 'i', key: 'AA==' }] })
    ).toThrow(/32-byte key/);
  });
});

describe('the manifest (a full reader)', () => {
  const tamper = (
    payload: EncryptedConfigPayload,
    edit: (leaves: Record<string, string>) => void
  ) => {
    const blob = JSON.parse(payload.encryptedBlob) as { leaves: Record<string, string> };
    edit(blob.leaves);
    return { ...payload, encryptedBlob: JSON.stringify(blob) };
  };

  it('control: the untouched blob opens whole', async () => {
    const { sdkKey, cek, payload } = await sealed();
    const out = await selectiveDecrypt(payload, cek, sdkKey, BINDING);
    expect(out.machines).toEqual(config.machines);
    expect(out.datastores).toEqual({});
    expect(out.deletedRepositories).toEqual([{ name: 'old' }]);
  });

  it('refuses a dropped leaf', async () => {
    const { sdkKey, cek, payload } = await sealed();
    const dropped = tamper(payload, (leaves) => {
      delete leaves[Object.keys(leaves)[0]];
    });
    await expect(selectiveDecrypt(dropped, cek, sdkKey, BINDING)).rejects.toBeInstanceOf(
      ConfigIntegrityError
    );
  });

  it('refuses an added leaf', async () => {
    const { sdkKey, cek, payload } = await sealed();
    const added = tamper(payload, (leaves) => {
      leaves.extra = Object.values(leaves)[0];
    });
    await expect(selectiveDecrypt(added, cek, sdkKey, BINDING)).rejects.toBeInstanceOf(
      ConfigIntegrityError
    );
  });

  it('refuses two leaves swapped between their ids', async () => {
    const { sdkKey, cek, payload } = await sealed();
    const swapped = tamper(payload, (leaves) => {
      const [a, b] = Object.keys(leaves);
      [leaves[a], leaves[b]] = [leaves[b], leaves[a]];
    });
    await expect(selectiveDecrypt(swapped, cek, sdkKey, BINDING)).rejects.toBeInstanceOf(
      ConfigIntegrityError
    );
  });
});
