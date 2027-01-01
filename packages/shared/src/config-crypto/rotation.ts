/**
 * Org key change — the client half (PLAN-config-unlock-security Design C2).
 *
 * A key change is a client-side operation by construction: the server never holds
 * the CEK, so it cannot re-encrypt anything. The admin's client draws a new CEK and
 * a new server secret, pulls every config and every archived version with the OLD
 * key, re-encrypts each under a fresh per-config content key (`configKeyVersion`
 * + 1) wrapped under the NEW CEK, seals the new CEK to every current member's
 * member public key, and re-wraps its own slots. The server's jobs are ordering
 * (nothing was pushed underneath), layer 3, and ending every executor session and
 * agent grant of the store.
 *
 * ## Why this file is NOT exported from config-crypto/index.ts
 *
 * Re-encrypting a config requires recomputing its field commitments, which is
 * defined over the config DOCUMENT (config-schema), not over raw bytes. So this
 * module depends on config-schema, while config-schema/payload.ts depends on
 * config-crypto. Putting it in the config-crypto barrel would close that loop
 * into an import cycle. Keeping it out of the barrel means the dependency runs
 * one way only — rotation -> config-schema -> config-crypto — and consumers
 * reach it through the '@rediacc/shared/config-crypto/rotation' subpath.
 */

import type { RdcConfig } from '../config-schema/index.js';
import {
  buildConfigPushPayload,
  decryptConfigPullPayload,
  fromFullConfig,
} from '../config-schema/index.js';
import { aesEncryptToString, exportAesKey } from './aes.js';
import { generateCek, generateServerSecret } from './cek.js';
import type { ComparedMemberKey } from './compared-key.js';
import { type ConfigContentKey, generateConfigKey } from './config-key.js';
import { sealCekToMember } from './member-key.js';
import type { SlotKdfParams, SlotMethod } from './slots.js';
import type { ConfigEnvelope, EncryptedConfigPayload, FullConfig } from './types.js';

/** A config as named by the key-change snapshot the server issued at `begin`. */
export interface RotationConfigRef {
  configId: string;
  teamId: string | null;
  /** The version the server saw at `begin`. The re-encrypted push must be this + 1. */
  version: number;
}

/** One version of a config the key change re-encrypts in place: an archived one, or the current one. */
export interface RotationHistoryRef {
  configId: string;
  teamId: string | null;
  version: number;
}

/** A member the new CEK is sealed to: their compared public key and its generation. */
export interface RotationMember {
  key: ComparedMemberKey;
  /** The member-key generation the seal is bound to. */
  memberKeyGeneration: number;
}

/** The new CEK, sealed to one member's public key (`cek_seals.sealed_cek`). */
export interface RotationSeal {
  targetUserId: string;
  memberKeyGeneration: number;
  /** JSON-serialized handoff v2 blob, bound to store, member and both generations. */
  sealedCek: string;
}

/** One of the initiator's own slots to re-wrap: its public kdfParams and the wrapping key it derives. */
export interface RotationSlotInput {
  method: SlotMethod;
  kdfParams: SlotKdfParams;
  /** deriveWrappingKey(slotSecret, NEW serverSecret). */
  wrappingKey: CryptoKey;
}

/** A re-wrapped slot, in the shape every slot write takes. */
export interface RotationSlotWrap {
  method: SlotMethod;
  kdfParams: SlotKdfParams;
  wrappedCek: string;
}

export { generateCek, generateServerSecret };

/**
 * Project a decrypted envelope back onto the config document: `fromFullConfig` (payload.ts), the one
 * inverse of the push projection. The CLI pull, the executor, the portal session and the key change
 * all rebuild through it, so the commitment pointer set a rebuilt document produces is the one the
 * next push commits.
 */
export function fullConfigToRdcConfig(decrypted: FullConfig): RdcConfig {
  return fromFullConfig(decrypted);
}

/**
 * The content key a key change gives one config: fresh, at the pulled `configKeyVersion` + 1,
 * wrapped under the generation the change commits. The
 * current version and every archived version of the config are re-encrypted under this one key.
 */
export async function rotatedConfigKey(
  current: Pick<ConfigEnvelope, 'configKeyVersion'>,
  newCekGeneration: number
): Promise<ConfigContentKey> {
  return {
    key: await generateConfigKey(),
    version: (current.configKeyVersion ?? 0) + 1,
    cekGeneration: newCekGeneration,
  };
}

/** What sealing one version again under the new keys takes. */
export interface ResealParams {
  newCek: CryptoKey;
  /** The config's new content key ({@link rotatedConfigKey}), shared by all its versions. */
  newConfigKey: ConfigContentKey;
  /** SDK key for the CURRENT epoch, which the re-encrypted blob is written under. */
  sdkDerivedForPush: CryptoKey;
  sdkEpoch: number;
  /** Version to write: the snapshot version plus one, or an archived version's own number. */
  version: number;
  /** The CEK generation `newCek` belongs to (the one the key change commits). */
  newCekGeneration: number;
  /** The store and config being rotated: the AAD binding of both the pulled and the new blob. */
  storeId: string;
  teamId?: string;
}

/**
 * Seal one opened version under a new CEK and a new content key, as envelope v5. A fresh FCK salt is
 * generated (by omitting `fckSalt`), so every commitment of the old envelope is dead. The server
 * applies no anti-downgrade check to a key change, so no prior is sent.
 *
 * `archived` marks a version of the history: one of the time before the policy record may hold a
 * `policy` field, and it comes back with it.
 */
export function resealOpenedVersion(
  opened: FullConfig,
  params: ResealParams & { archived?: boolean }
): Promise<EncryptedConfigPayload> {
  if (params.newConfigKey.cekGeneration !== params.newCekGeneration) {
    return Promise.reject(
      new Error(
        `The new content key is bound to CEK generation ${params.newConfigKey.cekGeneration}, the key change commits ${params.newCekGeneration}`
      )
    );
  }
  return buildConfigPushPayload(fullConfigToRdcConfig(opened), {
    version: params.version,
    sdkEpoch: params.sdkEpoch,
    sdkDerived: params.sdkDerivedForPush,
    cek: params.newCek,
    cekGeneration: params.newCekGeneration,
    storeId: params.storeId,
    teamId: params.teamId,
    configKey: params.newConfigKey,
    archived: params.archived,
  });
}

/**
 * Re-encrypt one pulled config version under a new CEK and a new content key ({@link resealOpenedVersion}).
 * The same call re-encrypts the current version (written as the snapshot version + 1) and each
 * archived version (written at its own version number).
 */
export async function reencryptConfig(
  params: ResealParams & {
    /** The pulled payload, as assembled from the pull (or version) response. */
    pulled: EncryptedConfigPayload;
    /** The old CEK: only decrypts, so the session custodian's non-extractable key serves. */
    oldCek: CryptoKey;
    /** SDK key for the epoch the version was PULLED at. */
    sdkDerivedForPull: CryptoKey;
    configId: string;
  }
): Promise<EncryptedConfigPayload> {
  const opened = await decryptConfigPullPayload(params.pulled, {
    cek: params.oldCek,
    sdkDerived: params.sdkDerivedForPull,
    binding: {
      storeId: params.storeId,
      configId: params.configId,
      teamId: params.teamId ?? null,
    },
  });
  return resealOpenedVersion(opened, params);
}

/**
 * Seal a new CEK to the members named, and wrap the initiator's own slots.
 *
 * A member is named with a compared key; whoever is not named gets no seal and is invited again. The
 * initiator gets none: their listed slots are wrapped directly under the new CEK. The server relays
 * the seals as opaque strings and can open none.
 *
 * `newCek` is the freshly generated, extractable key; its bytes are read once and zeroed.
 */
export async function distributeNewCek(params: {
  newCek: CryptoKey;
  storeId: string;
  /** The CEK generation the key change commits. */
  cekGeneration: number;
  members: RotationMember[];
  /** The initiator's slots to re-wrap now. */
  slots: RotationSlotInput[];
}): Promise<{ slots: RotationSlotWrap[]; seals: RotationSeal[] }> {
  const cekRaw = await exportAesKey(params.newCek);
  try {
    const slots: RotationSlotWrap[] = [];
    for (const slot of params.slots) {
      slots.push({
        method: slot.method,
        kdfParams: slot.kdfParams,
        wrappedCek: await aesEncryptToString(slot.wrappingKey, cekRaw),
      });
    }
    const seals: RotationSeal[] = [];
    for (const member of params.members) {
      seals.push({
        targetUserId: member.key.userId,
        memberKeyGeneration: member.memberKeyGeneration,
        sealedCek: await sealCekToMember(cekRaw, member.key, {
          storeId: params.storeId,
          userId: member.key.userId,
          cekGeneration: params.cekGeneration,
          memberKeyGeneration: member.memberKeyGeneration,
        }),
      });
    }
    return { slots, seals };
  } finally {
    cekRaw.fill(0);
  }
}
