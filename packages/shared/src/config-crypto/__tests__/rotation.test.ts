/**
 * Key change tests — the org-wide CEK change sequence, real crypto only.
 *
 * Push a config under the old CEK, re-encrypt it under a new CEK and a new
 * content key, seal the new CEK to every member's member key, re-wrap the
 * initiator's slot, and prove every party can decrypt afterwards, that the old
 * CEK and the old content key cannot, and that a member opens the seal with the
 * private key one of their slots unwraps.
 *
 * Imports go through the '@rediacc/shared/config-crypto/rotation' subpath on
 * purpose: rotation is deliberately kept out of the barrel (import-cycle
 * guard), so this test also pins that the subpath consumers use keeps working.
 */

import {
  distributeNewCek,
  generateCek,
  reencryptConfig,
  rotatedConfigKey,
} from '@rediacc/shared/config-crypto/rotation';
import { describe, expect, it } from 'vitest';
import type { RdcConfig } from '../../config-schema/index.js';
import { buildConfigPushPayload, decryptConfigPullPayload } from '../../config-schema/index.js';
import {
  cekUnwrap,
  deriveWrappingKey,
  exportAesKey,
  generateMemberKeyPair,
  generateSdkMaster,
  generateServerSecret,
  importAesKey,
  memberKeySlotRef,
  openCekSeal,
  randomBytes,
  sdkDerive,
  toBase64,
  unwrapEnvelopeConfigKey,
  unwrapMemberPrivateKey,
  wrapMemberPrivateKey,
} from '../index.js';
import { sealEnvelopeV3 } from './fixtures/envelope-v3.js';

/** Every payload of this file lives in one store; a reader binds to the config it asked for. */
const STORE_ID = 'store-1';
function readerBinding(payload: { envelope: { id: string; teamId?: string } }) {
  return {
    storeId: STORE_ID,
    configId: payload.envelope.id,
    teamId: payload.envelope.teamId ?? null,
  };
}

const TEST_CONFIG: RdcConfig = {
  schemaVersion: 3,
  id: '550e8400-e29b-41d4-a716-446655440000',
  version: 1,
  account: { userEmail: 'admin@example.com' },
  resources: {
    machines: { prod: { ip: '10.0.0.1', user: 'rediacc' } },
    // v3 families: rotation re-encrypts through fullConfigToRdcConfig, which silently dropped these before the family-drop fix. Carried here so the rotation path itself pins the round trip, not just the push/pull tests.
    datastores: { ds1: { backend: { kind: 'local', machine: 'prod', path: '/mnt/pool' } } },
    clusters: {
      c1: { provider: 'kvm', pools: [{ name: 'p', role: 'hyperconverged', count: 1 }] },
    },
    backupStrategies: {
      nightly: {
        destinations: [{ kind: 'hosted-service', name: 'off' }],
        schedule: '0 3 * * *',
      },
    },
    deletedRepositories: [
      {
        name: 'gone',
        tag: 'base',
        deletedAt: '2026-07-01T00:00:00Z',
        repositoryGuid: '1a2b3c4d-5e6f-4a8b-9c0d-e1f2a3b4c5d6',
        credential: 'archived-cred',
      },
    ],
  },
  credentials: {
    ssh: { privateKey: '-----BEGIN OPENSSH PRIVATE KEY-----\nrotation-test\n' },
  },
  encryption: { mode: 'plaintext' },
};

describe('org key change', () => {
  it('reencryptConfig + distributeNewCek: initiator and sealed member both decrypt, old keys are dead', async () => {
    // ── Store state before the change ──
    const sdkMaster = generateSdkMaster();
    const oldCek = await generateCek();

    const pullEpoch = 5913166;
    const pushEpoch = 5913167;
    const sdkForPull = await sdkDerive(sdkMaster, pullEpoch);
    const sdkForPush = await sdkDerive(sdkMaster, pushEpoch);

    // The config as it sits on the server: pushed under the OLD CEK.
    const pulled = await buildConfigPushPayload(TEST_CONFIG, {
      storeId: STORE_ID,
      version: 1,
      sdkEpoch: pullEpoch,
      sdkDerived: sdkForPull,
      cek: oldCek,
      cekGeneration: 1,
      teamId: 'team-1',
    });

    // ── Re-encrypt under a NEW CEK and a NEW content key ──
    const newCek = await generateCek();
    const newConfigKey = await rotatedConfigKey(pulled.envelope, 2);
    const reencrypted = await reencryptConfig({
      pulled,
      oldCek,
      newCek,
      newConfigKey,
      sdkDerivedForPull: sdkForPull,
      sdkDerivedForPush: sdkForPush,
      sdkEpoch: pushEpoch,
      version: 2,
      newCekGeneration: 2,
      storeId: STORE_ID,
      configId: TEST_CONFIG.id,
      teamId: 'team-1',
    });

    expect(reencrypted.envelope.version).toBe(2);
    // The content key is rotated: the next key version, wrapped under the new CEK generation.
    expect(reencrypted.envelope.envelopeVersion).toBe(4);
    expect(reencrypted.envelope.configKeyVersion).toBe(
      (pulled.envelope.configKeyVersion as number) + 1
    );
    expect(reencrypted.envelope.cekGeneration).toBe(2);
    const binding = readerBinding(reencrypted);
    const newKey = await unwrapEnvelopeConfigKey(reencrypted.envelope, newCek, binding);
    const pulledKey = await unwrapEnvelopeConfigKey(pulled.envelope, oldCek, binding);
    expect(toBase64(await exportAesKey(newKey))).not.toBe(toBase64(await exportAesKey(pulledKey)));
    expect(reencrypted.envelope.sdkEpoch).toBe(pushEpoch);
    // Fresh FCK salt: the old envelope's commitment HMACs must be dead.
    expect(reencrypted.envelope.commitments.fckSalt).not.toBe(pulled.envelope.commitments.fckSalt);

    // The old CEK is dead against the new blob.
    await expect(
      decryptConfigPullPayload(reencrypted, {
        cek: oldCek,
        sdkDerived: sdkForPush,
        binding: readerBinding(reencrypted),
      })
    ).rejects.toThrow();

    // ── Distribution: initiator slot re-wrap + a seal per member ──
    const newServerSecret = generateServerSecret();
    const initiatorPrf = randomBytes(32);
    const initiatorWrappingKey = await deriveWrappingKey(initiatorPrf, newServerSecret);
    const initiatorParams = { method: 'passkey' as const, credentialId: 'cred-i' };

    const member = await generateMemberKeyPair();
    const memberPrf = randomBytes(32);
    const memberSlotRef = memberKeySlotRef({ method: 'passkey', credentialId: 'cred-m' });
    const wrapCtx = { storeId: STORE_ID, userId: 'member', slotRef: memberSlotRef, generation: 1 };
    const memberWrap = await wrapMemberPrivateKey(member.privateKey, memberPrf, wrapCtx);

    const { slots, seals } = await distributeNewCek({
      newCek,
      storeId: STORE_ID,
      cekGeneration: 2,
      members: [{ userId: 'member', spki: member.spki, memberKeyGeneration: 1 }],
      slots: [{ method: 'passkey', kdfParams: initiatorParams, wrappingKey: initiatorWrappingKey }],
    });

    expect(seals.map((s) => s.targetUserId)).toEqual(['member']);
    expect(slots).toHaveLength(1);
    expect(slots[0].kdfParams).toEqual(initiatorParams);

    // Initiator: unwrap the re-wrapped slot → decrypt the re-encrypted config.
    const initiatorCek = await cekUnwrap(slots[0].wrappedCek, initiatorWrappingKey);
    const initiatorView = await decryptConfigPullPayload(reencrypted, {
      cek: initiatorCek,
      sdkDerived: sdkForPush,
      binding: readerBinding(reencrypted),
    });
    expect(initiatorView.machines).toEqual({ prod: { ip: '10.0.0.1', user: 'rediacc' } });

    // Member: unwrap the member key with the slot secret → open the seal → decrypt.
    const memberPrivate = await unwrapMemberPrivateKey(memberWrap, memberPrf, wrapCtx);
    const memberCekRaw = await openCekSeal(seals[0].sealedCek, memberPrivate, {
      storeId: STORE_ID,
      userId: 'member',
      cekGeneration: 2,
      memberKeyGeneration: 1,
    });
    expect(toBase64(memberCekRaw)).toBe(toBase64(await exportAesKey(newCek)));

    const memberCek = await importAesKey(memberCekRaw);
    const memberView = await decryptConfigPullPayload(reencrypted, {
      cek: memberCek,
      sdkDerived: sdkForPush,
      binding: readerBinding(reencrypted),
    });
    expect(memberView.ssh).toEqual({
      privateKey: '-----BEGIN OPENSSH PRIVATE KEY-----\nrotation-test\n',
    });
    expect(memberView.teamId).toBe('team-1');

    // The committed account section and the v3 families made it through the re-encryption intact.
    expect(memberView.account).toEqual(TEST_CONFIG.account);
    expect(memberView.datastores).toEqual(TEST_CONFIG.resources?.datastores);
    expect(memberView.clusters).toEqual(TEST_CONFIG.resources?.clusters);
    expect(memberView.backupStrategies).toEqual(TEST_CONFIG.resources?.backupStrategies);
    expect(memberView.deletedRepositories).toEqual(TEST_CONFIG.resources?.deletedRepositories);
  });

  it("an archived version is re-encrypted at its own number under the config's one new content key", async () => {
    const sdkMaster = generateSdkMaster();
    const sdk = await sdkDerive(sdkMaster, 5913166);
    const oldCek = await generateCek();
    const newCek = await generateCek();
    const base = {
      storeId: STORE_ID,
      sdkEpoch: 5913166,
      sdkDerived: sdk,
      cek: oldCek,
      cekGeneration: 1,
      teamId: 'team-1',
    };
    const v1 = await buildConfigPushPayload(TEST_CONFIG, { ...base, version: 1 });
    const v2 = await buildConfigPushPayload(TEST_CONFIG, { ...base, version: 2 });
    const newConfigKey = await rotatedConfigKey(v2.envelope, 2);
    const common = {
      oldCek,
      newCek,
      newConfigKey,
      sdkDerivedForPull: sdk,
      sdkDerivedForPush: sdk,
      sdkEpoch: 5913166,
      newCekGeneration: 2,
      storeId: STORE_ID,
      configId: TEST_CONFIG.id,
      teamId: 'team-1',
    };
    const archived = await reencryptConfig({ ...common, pulled: v1, version: 1 });
    const current = await reencryptConfig({ ...common, pulled: v2, version: 3 });
    expect(archived.envelope.version).toBe(1);
    expect(archived.envelope.configKeyVersion).toBe(current.envelope.configKeyVersion);
    const view = await decryptConfigPullPayload(archived, {
      cek: newCek,
      sdkDerived: sdk,
      binding: readerBinding(archived),
    });
    expect(view.machines).toEqual({ prod: { ip: '10.0.0.1', user: 'rediacc' } });
    await expect(
      decryptConfigPullPayload(archived, {
        cek: oldCek,
        sdkDerived: sdk,
        binding: readerBinding(archived),
      })
    ).rejects.toThrow();
  });

  it('refuses a content key bound to another CEK generation', async () => {
    const sdk = await sdkDerive(generateSdkMaster(), 5913166);
    const oldCek = await generateCek();
    const pulled = await buildConfigPushPayload(TEST_CONFIG, {
      storeId: STORE_ID,
      version: 1,
      sdkEpoch: 5913166,
      sdkDerived: sdk,
      cek: oldCek,
      cekGeneration: 1,
    });
    await expect(
      reencryptConfig({
        pulled,
        oldCek,
        newCek: await generateCek(),
        newConfigKey: await rotatedConfigKey(pulled.envelope, 3),
        sdkDerivedForPull: sdk,
        sdkDerivedForPush: sdk,
        sdkEpoch: 5913166,
        version: 2,
        newCekGeneration: 2,
        storeId: STORE_ID,
        configId: TEST_CONFIG.id,
      })
    ).rejects.toThrow(/generation/);
  });

  it('a stored v3 config gets a fresh content key at version 1', async () => {
    const sdkMaster = generateSdkMaster();
    const oldCek = await generateCek();
    const newCek = await generateCek();
    const sdk = await sdkDerive(sdkMaster, 5913166);
    const pulled = await sealEnvelopeV3(
      {
        envelopeVersion: 3,
        id: TEST_CONFIG.id,
        version: 4,
        sdkEpoch: 5913166,
        teamId: 'team-1',
        commitments: { alg: 'HMAC-SHA256', fckSalt: '', fields: {} },
        machines: { prod: { ip: '10.0.0.1', user: 'rediacc' } },
      },
      sdk,
      oldCek,
      { storeId: STORE_ID, sdkEpoch: 5913166, commitEntries: [] }
    );
    const reencrypted = await reencryptConfig({
      pulled,
      oldCek,
      newCek,
      newConfigKey: await rotatedConfigKey(pulled.envelope, 3),
      sdkDerivedForPull: sdk,
      sdkDerivedForPush: sdk,
      sdkEpoch: 5913166,
      version: 5,
      newCekGeneration: 3,
      storeId: STORE_ID,
      configId: TEST_CONFIG.id,
      teamId: 'team-1',
    });
    expect(reencrypted.envelope.envelopeVersion).toBe(4);
    expect(reencrypted.envelope.configKeyVersion).toBe(1);
    expect(reencrypted.envelope.cekGeneration).toBe(3);
    const view = await decryptConfigPullPayload(reencrypted, {
      cek: newCek,
      sdkDerived: sdk,
      binding: readerBinding(reencrypted),
    });
    expect(view.machines).toEqual({ prod: { ip: '10.0.0.1', user: 'rediacc' } });
  });
});
