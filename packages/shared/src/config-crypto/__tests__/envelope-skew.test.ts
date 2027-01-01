/**
 * Format skew between rdc releases. Envelope v5 is a clean break: a reader opens v5 only. These pin
 * both directions of the gap: an envelope this reader is too old for names the gap, an older one
 * names the clean break, and a v5 blob relabelled to an older version (what an older rdc does) is
 * refused before any key is touched.
 */

import { describe, expect, it } from 'vitest';
import {
  ConfigEnvelopeTooNewError,
  ConfigIntegrityError,
  generateAesKey,
  generateCek,
  generateConfigKey,
  selectiveDecrypt,
  selectiveEncrypt,
  UnsupportedEnvelopeVersionError,
} from '../index.js';
import type { EncryptedConfigPayload, FullConfig } from '../types.js';

const STORE = 'store-skew';

const config: FullConfig = {
  envelopeVersion: 5,
  id: '550e8400-e29b-41d4-a716-446655440001',
  version: 7,
  sdkEpoch: 5913166,
  commitments: { alg: 'HMAC-SHA256', fckSalt: '', fields: {} },
  machines: { server1: { ip: '10.0.0.1', port: 22 } },
};

function bindingOf(payload: EncryptedConfigPayload) {
  return { storeId: STORE, configId: payload.envelope.id, teamId: payload.envelope.teamId ?? null };
}

async function sealed() {
  const sdkKey = await generateAesKey();
  const cek = await generateCek();
  const payload = await selectiveEncrypt(config, sdkKey, cek, {
    storeId: STORE,
    sdkEpoch: config.sdkEpoch,
    commitEntries: [],
    configKey: { key: await generateConfigKey(), version: 1, cekGeneration: 1 },
  });
  return { sdkKey, cek, payload };
}

function relabelled(payload: EncryptedConfigPayload, version: number): EncryptedConfigPayload {
  return {
    ...payload,
    envelope: { ...payload.envelope, envelopeVersion: version as 5 },
  };
}

describe('envelope skew', () => {
  it('reads its own v5 blob (positive control)', async () => {
    const { sdkKey, cek, payload } = await sealed();
    expect(payload.envelope.envelopeVersion).toBe(5);
    const out = await selectiveDecrypt(payload, cek, sdkKey, bindingOf(payload));
    expect(out.machines).toEqual(config.machines);
  });

  it('a v5 blob relabelled v4, v3 or v2 names the clean break, not the integrity check', async () => {
    const { sdkKey, cek, payload } = await sealed();
    for (const version of [4, 3, 2]) {
      const older = relabelled(payload, version);
      const err = await selectiveDecrypt(older, cek, sdkKey, bindingOf(older)).catch(
        (e: unknown) => e
      );
      expect(err).toBeInstanceOf(UnsupportedEnvelopeVersionError);
      expect(err).not.toBeInstanceOf(ConfigIntegrityError);
      expect((err as Error).message).toContain('reads envelope v5 only');
    }
  });

  it('a v6 envelope names the gap, not the slot key', async () => {
    const { sdkKey, cek, payload } = await sealed();
    const v6 = relabelled(payload, 6);
    const err = await selectiveDecrypt(v6, cek, sdkKey, bindingOf(v6)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConfigEnvelopeTooNewError);
    expect(err).not.toBeInstanceOf(ConfigIntegrityError);
    expect((err as Error).message).toBe(
      'Written by a newer rdc (envelope v6); this build reads v5. Upgrade rdc.'
    );
  });

  it('an envelope with no version keeps the unsupported-version error', async () => {
    const { sdkKey, cek, payload } = await sealed();
    const none = relabelled(payload, undefined as unknown as number);
    const err = await selectiveDecrypt(none, cek, sdkKey, bindingOf(none)).catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(ConfigEnvelopeTooNewError);
    expect((err as Error).message).toContain('Unsupported envelope version');
  });
});
