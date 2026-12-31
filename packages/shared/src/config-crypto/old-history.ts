/**
 * Opens an archived version that is sealed as envelope v3 or v4, for one use alone: the page that changes the vault key
 * seals the whole history anew, and a version of an older form comes back in today's form with it (selective.ts).
 *
 * ITS END. Every client writes v5 since 2026-12-02. A key change leaves only v5 behind, and the server keeps the newest
 * 100 versions of a config and older ones for nine months. This file goes, with its caller's branch, once no vault holds
 * a version of an older form; until a server has counted that, no date stands for it.
 *
 * NOT FOR ANYTHING ELSE. No current version, no read of a config, not in rdc and not in the command service: those take
 * v5 and refuse the rest. The module is not part of the config-crypto barrel. old-history.test.ts holds that no file of the
 * packages but a test imports it, and key-change-history.test.ts of the portal holds the one page that may.
 *
 * WHAT THE OLD FORMS PROTECT. The blob is one AES-GCM piece whose additional data is made here from the reader's own
 * pointer and from the envelope at hand:
 *
 *   'rediacc-config-aad-v3' NUL canonical({ v: 3, storeId, configId, teamId | null, version, sdkEpoch,
 *                                           commitments: SHA-256(canonical({ alg, fckSalt, fields })) })
 *   'rediacc-config-aad-v4' NUL the same with v: 4 and configKeyVersion
 *
 * So a blob served for another store, config, team, version number or epoch, one with a changed byte, and one beside
 * edited commitments do not open. v4 is sealed under the config's content key, whose wrap names the store, config, team,
 * key version and CEK generation. v3 is sealed under the CEK itself and names no generation; only the CEK it was made
 * under opens it.
 *
 * WHAT v5 ADDS. Each leaf is sealed on its own under its own key, bound to its pointer, with a sealed list of all leaves.
 * In the old forms the blob is whole or it does not open, so no leaf of it can be dropped or swapped either.
 *
 * WHAT CANNOT BE NOTICED, in the old forms and in v5 alike: who sealed a version, since everybody who held the key at the
 * time could; which of two blobs counted when two devices sealed the same version number; that a version is missing;
 * and `lastModified`, `orgId` and the date of the history row, which no seal covers. None of them is carried over.
 *
 * v2 is not opened: it is bound to no config and no version, so a blob of it could be any config at any time.
 */

import { canonicalize } from './canonical.js';
import { commitmentsDigest } from './commitments.js';
import { unwrapConfigKey } from './config-key.js';
import { ConfigIntegrityError } from './errors.js';
import { configDecrypt } from './layers.js';
import type {
  ConfigBinding,
  ConfigEnvelope,
  ConfigSensitiveData,
  EncryptedConfigPayload,
  FullConfig,
} from './types.js';

/** The older forms this module opens. */
const OLD_VERSIONS = [3, 4] as const;
type OldVersion = (typeof OLD_VERSIONS)[number];

/** Keys of the envelope: no old client sealed one of them inside the blob, and there it would stand over the real one. */
const ENVELOPE_ONLY = [
  'id',
  'version',
  'teamId',
  'orgId',
  'lastModified',
  'sdkEpoch',
  'envelopeVersion',
  'commitments',
  'wrappedConfigKey',
  'configKeyVersion',
  'cekGeneration',
] as const;

/** Whether an envelope is of a form that only {@link openOldHistoryVersion} opens. */
export function isOldHistoryEnvelope(envelope: { envelopeVersion: unknown }): boolean {
  return (OLD_VERSIONS as readonly unknown[]).includes(envelope.envelopeVersion);
}

function oldAad(
  form: OldVersion,
  binding: ConfigBinding,
  envelope: ConfigEnvelope,
  digest: string
): Uint8Array {
  const domain = new TextEncoder().encode(`rediacc-config-aad-v${form}\0`);
  const body = canonicalize({
    v: form,
    storeId: binding.storeId,
    configId: binding.configId,
    teamId: binding.teamId ?? null,
    version: envelope.version,
    sdkEpoch: envelope.sdkEpoch,
    ...(form === 4 ? { configKeyVersion: envelope.configKeyVersion } : {}),
    commitments: digest,
  });
  const out = new Uint8Array(domain.length + body.length);
  out.set(domain, 0);
  out.set(body, domain.length);
  return out;
}

/** The key a blob is sealed under: the CEK in v3, the config's content key in v4. */
function sealedUnder(
  form: OldVersion,
  envelope: ConfigEnvelope,
  cek: CryptoKey,
  binding: ConfigBinding
): Promise<CryptoKey> {
  if (form === 3) return Promise.resolve(cek);
  const { wrappedConfigKey, configKeyVersion, cekGeneration } = envelope;
  if (
    typeof wrappedConfigKey !== 'string' ||
    !Number.isInteger(configKeyVersion) ||
    Number(configKeyVersion) < 1 ||
    !Number.isInteger(cekGeneration) ||
    Number(cekGeneration) < 0
  ) {
    throw new ConfigIntegrityError(
      'An envelope v4 carries a content key, its version and a generation.'
    );
  }
  return unwrapConfigKey(wrappedConfigKey, cek, {
    storeId: binding.storeId,
    configId: binding.configId,
    teamId: binding.teamId ?? null,
    configKeyVersion: Number(configKeyVersion),
    cekGeneration: Number(cekGeneration),
  });
}

function sectionsOf(json: string): ConfigSensitiveData {
  let sections: unknown;
  try {
    sections = JSON.parse(json);
  } catch {
    sections = null;
  }
  if (sections === null || typeof sections !== 'object' || Array.isArray(sections)) {
    throw new ConfigIntegrityError('The sealed content of the version is not a config.');
  }
  if (ENVELOPE_ONLY.some((key) => Object.hasOwn(sections as object, key))) {
    throw new ConfigIntegrityError('The sealed content of the version names its own envelope.');
  }
  return sections as ConfigSensitiveData;
}

/**
 * Open one archived version of an older form as the version it was asked for.
 *
 * @throws ConfigIntegrityError when the envelope is of no form this module opens, names another version than `version`,
 *   or the blob is not the one sealed for `binding`, this envelope and this key.
 */
export async function openOldHistoryVersion(
  payload: EncryptedConfigPayload,
  keys: { cek: CryptoKey; sdkDerived: CryptoKey; binding: ConfigBinding; version: number }
): Promise<FullConfig> {
  const { cek, sdkDerived, binding, version } = keys;
  const { envelope } = payload;
  if (!isOldHistoryEnvelope(envelope)) {
    throw new ConfigIntegrityError('The version is of no older form that can be opened.');
  }
  if (envelope.version !== version) {
    throw new ConfigIntegrityError(
      'The server answered with another version than the one asked for.'
    );
  }
  const form = envelope.envelopeVersion as unknown as OldVersion;
  const key = await sealedUnder(form, envelope, cek, binding);
  const aad = oldAad(form, binding, envelope, await commitmentsDigest(envelope.commitments));
  const sections = sectionsOf(await configDecrypt(payload.encryptedBlob, key, sdkDerived, aad));
  // Of the envelope only what the seal covers goes on, and the names come from the reader.
  return {
    ...sections,
    envelopeVersion: 5,
    id: binding.configId,
    version,
    sdkEpoch: envelope.sdkEpoch,
    ...(binding.teamId ? { teamId: binding.teamId } : {}),
    commitments: envelope.commitments,
  };
}
