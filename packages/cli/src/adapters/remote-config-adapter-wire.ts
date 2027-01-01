/**
 * The wire shapes of the remote config adapter that hold no adapter state: the payload a pull
 * opens, the label fields and prior a push carries, and the material a `/session` response yields
 * (split out of remote-config-adapter.ts to keep it within the file size budget).
 */

import {
  type ConfigBinding,
  configNameBlind,
  ENVELOPE_VERSION,
  type EncryptedConfigPayload,
  fromBase64,
  importAesKey,
  sealConfigLabel,
} from '@rediacc/shared/config-crypto';
import { envelopeConfigKeyWrap, type PushPrior } from '@rediacc/shared/config-schema';
import type { RdcConfig } from '../types/index.js';
import { sessionApprovalTapOf, sessionPrincipalOf } from './remote-config-session.js';
import type { PulledEnvelope, SessionMaterial } from './remote-config-types.js';
import type { SyncRecord } from './remote-token-storage.js';

/** The encrypted payload a pull or version read carries, in the shape `selectiveDecrypt` opens. */
export function pulledPayload(data: PulledEnvelope): EncryptedConfigPayload {
  const { envelope } = data;
  return {
    envelope: {
      envelopeVersion: envelope.envelopeVersion as typeof ENVELOPE_VERSION,
      id: envelope.configId,
      version: envelope.version,
      sdkEpoch: envelope.sdkEpoch,
      teamId: envelope.teamId ?? undefined,
      lastModified: envelope.lastModified,
      commitments: envelope.commitments,
      ...(envelopeConfigKeyWrap(envelope) ?? {}),
    },
    encryptedBlob: data.configData,
    hmac: data.hmac,
  };
}

/** The sealed label and name blind a push carries when it names the config; none otherwise. */
export async function labelFields(
  cek: CryptoKey,
  binding: ConfigBinding,
  labelName: string | undefined
) {
  if (labelName === undefined) return {};
  return {
    labelSealed: await sealConfigLabel(cek, binding, labelName),
    nameBlind: await configNameBlind(cek, binding.teamId, labelName),
  };
}

/**
 * What the server holds, as this device last saw it, when that is the version being replaced:
 * the stored envelope version, salt and content-key wrap, plus the document the edit came
 * from. Any other version means this device has not seen the copy it overwrites; the push then
 * goes without one (and a version conflict or a precondition refusal follows).
 */
export function pushPriorOf(
  seen: SyncRecord | undefined,
  currentVersion: number,
  base: RdcConfig | undefined
): PushPrior | undefined {
  // A record kept across a re-enrollment may lack its salt until the next pull records it again.
  if (seen?.highWater !== currentVersion || seen.fckSalt === undefined) return undefined;
  // A record of an older envelope names a copy no client opens any more (clean break): no prior.
  if (seen.envelopeVersion !== ENVELOPE_VERSION) return undefined;
  return {
    envelopeVersion: ENVELOPE_VERSION,
    fckSalt: seen.fckSalt,
    ...(base ? { base } : {}),
    ...(seen.configKey ? { configKey: seen.configKey } : {}),
  };
}

/** The `/session` response as the crypto material and member the adapter works with. */
export async function sessionMaterialOf(data: {
  server_secret: string;
  sdk_derived: string;
  sdkEpoch: number;
  cekGeneration?: number;
  orgRole?: unknown;
  userEmail?: unknown;
  approvalTap?: unknown;
}): Promise<SessionMaterial> {
  return {
    serverSecret: fromBase64(data.server_secret),
    sdkDerived: await importAesKey(fromBase64(data.sdk_derived)),
    sdkEpoch: data.sdkEpoch,
    cekGeneration: data.cekGeneration,
    principal: sessionPrincipalOf(data.orgRole, data.userEmail),
    approvalTap: sessionApprovalTapOf(data.approvalTap),
  };
}
