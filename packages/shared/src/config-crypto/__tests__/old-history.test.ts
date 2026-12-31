/**
 * An archived version of envelope v3 or v4 opens for a key change and comes back whole as v5, and nothing else opens it.
 * The versions in the fixture were sealed by the clients of their time, with keys that belong to no vault.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { decryptConfigPullPayload, fromFullConfig } from '../../config-schema/index.js';
import {
  ConfigIntegrityError,
  fromBase64,
  generateCek,
  importAesKey,
  UnsupportedEnvelopeVersionError,
} from '../index.js';
import { isOldHistoryEnvelope, openOldHistoryVersion } from '../old-history.js';
import { reencryptConfig, resealOpenedVersion, rotatedConfigKey } from '../rotation.js';
import type { EncryptedConfigPayload } from '../types.js';
import fixture from './fixtures/old-history.json' with { type: 'json' };

interface Sealed {
  sealedBy: string;
  teamId: string | null;
  document: Record<string, unknown>;
  payload: EncryptedConfigPayload;
}
const VERSIONS = fixture.versions as unknown as Sealed[];
const { storeId, configId } = fixture;
const sdkOf = (epoch: number) =>
  importAesKey(fromBase64((fixture.sdk as Record<string, string>)[String(epoch)] ?? ''));

async function keysOf({ payload, teamId }: Sealed) {
  return {
    cek: await importAesKey(fromBase64(fixture.cek)),
    sdkDerived: await sdkOf(payload.envelope.sdkEpoch),
    binding: { storeId, configId, teamId },
    version: payload.envelope.version,
  };
}
const named = VERSIONS.map(
  (sealed) => [`${sealed.sealedBy} at ${sealed.payload.envelope.version}`, sealed] as const
);
/** The version with another envelope or content, as a server could hand it out. */
const altered = (
  sealed: Sealed,
  envelope: object,
  encryptedBlob = sealed.payload.encryptedBlob
): EncryptedConfigPayload => ({
  envelope: { ...sealed.payload.envelope, ...envelope },
  encryptedBlob,
});

describe('an archived version of an older form', () => {
  it('the fixture holds both forms, with and without a team', () => {
    const forms = VERSIONS.map(({ payload, teamId }) => [
      payload.envelope.envelopeVersion as number,
      teamId !== null,
    ]);
    expect(forms).toEqual([
      [3, false],
      [3, true],
      [4, false],
      [4, true],
    ]);
  });

  it.each(named)('%s opens with what was saved', async (_name, sealed) => {
    expect(isOldHistoryEnvelope(sealed.payload.envelope)).toBe(true);
    const opened = await openOldHistoryVersion(sealed.payload, await keysOf(sealed));
    expect(fromFullConfig(opened)).toMatchObject(sealed.document);
  });

  it.each(named)('%s comes back whole as v5 under the new keys', async (_name, sealed) => {
    const keys = await keysOf(sealed);
    const opened = await openOldHistoryVersion(sealed.payload, keys);
    const newCek = await generateCek();
    const resealed = await resealOpenedVersion(opened, {
      newCek,
      newConfigKey: await rotatedConfigKey({ configKeyVersion: 3 }, 2),
      sdkDerivedForPush: keys.sdkDerived,
      sdkEpoch: sealed.payload.envelope.sdkEpoch,
      version: keys.version,
      newCekGeneration: 2,
      storeId,
      teamId: sealed.teamId ?? undefined,
      archived: true,
    });
    expect(resealed.envelope).toMatchObject({ envelopeVersion: 5, version: keys.version });
    const again = await decryptConfigPullPayload(resealed, { ...keys, cek: newCek });
    expect(fromFullConfig(again)).toEqual(fromFullConfig(opened));
    await expect(decryptConfigPullPayload(resealed, keys)).rejects.toThrow(ConfigIntegrityError);
  });

  it('with a policy field is not written as a current version', async () => {
    const [sealed] = VERSIONS as [Sealed];
    const keys = await keysOf(sealed);
    const opened = await openOldHistoryVersion(sealed.payload, keys);
    expect((opened as { policy?: unknown }).policy).toBeDefined();
    await expect(
      resealOpenedVersion(opened, {
        newCek: await generateCek(),
        newConfigKey: await rotatedConfigKey({}, 2),
        sdkDerivedForPush: keys.sdkDerived,
        sdkEpoch: 1,
        version: 2,
        newCekGeneration: 2,
        storeId,
      })
    ).rejects.toThrow('policy');
  });

  describe.each(named)('%s does not open', (_name, sealed) => {
    const refused = async (payload: EncryptedConfigPayload, more: object = {}) =>
      expect(
        openOldHistoryVersion(payload, { ...(await keysOf(sealed)), ...more })
      ).rejects.toThrow(ConfigIntegrityError);
    const { envelope, encryptedBlob } = sealed.payload;

    it('as another version, also when the envelope is given that number', async () => {
      await refused(sealed.payload, { version: envelope.version + 1 });
      await refused(altered(sealed, { version: 9 }), { version: 9 });
    });

    it('for another store, config or team', async () => {
      const { binding } = await keysOf(sealed);
      await refused(sealed.payload, { binding: { ...binding, storeId: 'store-2' } });
      await refused(sealed.payload, { binding: { ...binding, configId: 'config-2' } });
      await refused(sealed.payload, { binding: { ...binding, teamId: 'team-2' } });
    });

    it('with a changed byte, another epoch or edited commitments', async () => {
      const at = Math.floor(encryptedBlob.length / 2);
      const other = encryptedBlob[at] === 'A' ? 'B' : 'A';
      await refused(
        altered(sealed, {}, encryptedBlob.slice(0, at) + other + encryptedBlob.slice(at + 1))
      );
      await refused(altered(sealed, { sdkEpoch: envelope.sdkEpoch + 1 }));
      const [first = ''] = Object.keys(envelope.commitments.fields);
      const { [first]: dropped, ...fields } = envelope.commitments.fields;
      expect(dropped).toBeDefined();
      await refused(altered(sealed, { commitments: { ...envelope.commitments, fields } }));
    });

    it('under another key, or named as another form', async () => {
      await refused(sealed.payload, { cek: await generateCek() });
      for (const envelopeVersion of [2, 3, 4, 5].filter((v) => v !== envelope.envelopeVersion)) {
        await refused(altered(sealed, { envelopeVersion }));
      }
    });

    it('with the content of another version of the same config', async () => {
      for (const { payload } of VERSIONS.filter((one) => one !== sealed)) {
        await refused(altered(sealed, {}, payload.encryptedBlob));
      }
    });
  });

  it('is refused by every other reader', async () => {
    for (const sealed of VERSIONS) {
      const keys = await keysOf(sealed);
      await expect(decryptConfigPullPayload(sealed.payload, keys)).rejects.toThrow(
        UnsupportedEnvelopeVersionError
      );
      await expect(
        reencryptConfig({
          pulled: sealed.payload,
          oldCek: keys.cek,
          sdkDerivedForPull: keys.sdkDerived,
          configId,
          newCek: keys.cek,
          newConfigKey: await rotatedConfigKey({}, 2),
          sdkDerivedForPush: keys.sdkDerived,
          sdkEpoch: 1,
          version: 1,
          newCekGeneration: 2,
          storeId,
        })
      ).rejects.toThrow(UnsupportedEnvelopeVersionError);
    }
  });

  // The one page that may is held by its own test (private/account/web, key-change-history.test.ts).
  it('is imported by nothing in the packages but tests, rdc and the command service among them', () => {
    let found = '';
    try {
      found = execFileSync('git', ['grep', '-lE', "old-history(\\.js)?'", '--', 'packages'], {
        cwd: path.resolve(import.meta.dirname, '../../../../..'),
        encoding: 'utf8',
      });
    } catch (error) {
      // git grep answers 1 when no file holds the name.
      expect((error as { status?: number }).status).toBe(1);
    }
    expect(found.split('\n').filter((file) => file && !file.includes('__tests__'))).toEqual([]);
  });
});
