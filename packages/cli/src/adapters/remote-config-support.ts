/**
 * The pure parts of the remote config adapter: the failures it classifies, and the sync record and
 * optional-field helpers that hold no adapter state (split out of remote-config-adapter.ts to keep
 * it within the file size budget).
 */

import {
  type ConfigBinding,
  ConfigEnvelopeTooNewError,
  cekUnwrap,
  configNameBlind,
  deriveWrappingKey,
  ENVELOPE_VERSION,
  type EncryptedConfigPayload,
  fromBase64,
  importAesKey,
  sealConfigLabel,
  UnsupportedEnvelopeVersionError,
} from '@rediacc/shared/config-crypto';
import { envelopeConfigKeyWrap, type PushPrior } from '@rediacc/shared/config-schema';
import { t } from '../i18n/index.js';
import { rdcCommand } from '../services/config/config-name.js';
import { RemoteTokenRefreshError } from '../services/config/device-token-refresh.js';
import type { RdcConfig } from '../types/index.js';
import {
  isNetworkError,
  type RemoteAuthError,
  RemoteConfigUndecryptableError,
  RemoteEnvelopeTooOldError,
  RemotePasskeySecretMissingError,
  RemoteRollbackError,
  RemoteStaleSlotError,
  RemoteTeamForbiddenError,
  RemoteTeamNotFoundError,
  RemoteTokenExpiredError,
} from './remote-config-errors.js';
import { sessionApprovalTapOf, sessionPrincipalOf } from './remote-config-session.js';
import type { PulledEnvelope, SessionMaterial } from './remote-config-types.js';
import type { SyncRecord } from './remote-token-storage.js';

/** `fields` without its undefined entries, for spreading into a request body or record. */
export function optionalFields<T extends Record<string, number | undefined>>(
  fields: T
): Partial<T> {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined)
  ) as Partial<T>;
}

/**
 * Refuse a pull older than what this device saw: the version and the envelope version are both
 * authentic (each version's AAD names them), so a lower one than recorded is an old copy served back.
 */
export function refuseRollback(
  configId: string,
  configName: string,
  seen: SyncRecord | undefined,
  envelope: PulledEnvelope['envelope']
): void {
  if (!seen) return;
  if (envelope.version < seen.highWater) {
    throw new RemoteRollbackError(
      t('commands.vault.rollback', {
        configId,
        version: String(envelope.version),
        highWater: String(seen.highWater),
      })
    );
  }
  if (envelope.envelopeVersion < seen.envelopeVersion) {
    throw new RemoteRollbackError(t('commands.vault.envelopeDowngrade', { config: configName }));
  }
}

/** The sync record of a pulled or pushed envelope: its version, salt, content-key wrap, and the generation. */
export function buildSyncRecord(
  bindingKey: string,
  envelope: Pick<PulledEnvelope['envelope'], 'envelopeVersion' | 'commitments'> & {
    wrappedConfigKey?: string;
    configKeyVersion?: number;
    cekGeneration?: number;
  },
  highWater: number,
  cekGeneration: number | undefined,
  previous: SyncRecord | undefined
): SyncRecord {
  const configKey = envelopeConfigKeyWrap(envelope);
  return {
    binding: bindingKey,
    highWater,
    envelopeVersion: envelope.envelopeVersion,
    fckSalt: envelope.commitments.fckSalt,
    ...(configKey ? { configKey } : {}),
    ...(cekGeneration === undefined ? {} : { cekGeneration }),
    ...(previous?.policyHighWater ? { policyHighWater: previous.policyHighWater } : {}),
    ...(previous?.policyContext ? { policyContext: previous.policyContext } : {}),
  };
}

/**
 * Turn a selectiveDecrypt failure into something the user can act on.
 *
 * The two failure modes carry different meanings and different recoveries, and
 * the protocol does distinguish them: the CEK layer (the content-key wrap and
 * each leaf's tag under its envelope v5 AAD) fails
 * when the blob is not the one sealed for this config, version and team, or was
 * sealed under a different CEK than the slot handed this device, while a
 * failure PAST it means the CEK layer opened and the server-derived session
 * layer did not.
 */
export function classifyDecryptFailure(
  storeId: string,
  error: unknown,
  configId: string,
  configName: string,
  storedVersion: number
): Error {
  const detail = error instanceof Error ? error.message : String(error);

  // An envelope older than v5 opens in no client; the one way forward is the re-seal `vault enable` runs from a device whose cache is at the stored version.
  if (error instanceof UnsupportedEnvelopeVersionError) {
    return new RemoteEnvelopeTooOldError(
      error.envelopeVersion,
      storedVersion,
      t('commands.vault.envelopeTooOld', {
        config: configName,
        envelope: String(error.envelopeVersion),
        current: ENVELOPE_VERSION,
        version: String(storedVersion),
        cmd: rdcCommand('vault enable', configName),
      })
    );
  }

  // The envelope-version guard already names its own problem.
  if (detail.includes('envelope version')) return error as Error;

  // An envelope newer than this rdc reads is a version gap, not a wrong slot key.
  if (error instanceof ConfigEnvelopeTooNewError) {
    return new RemoteConfigUndecryptableError(
      t('commands.vault.envelopeTooNew', {
        config: configName,
        envelope: error.envelopeVersion,
        current: ENVELOPE_VERSION,
      })
    );
  }

  if (error instanceof Error && error.name === 'ConfigIntegrityError') {
    return new RemoteConfigUndecryptableError(
      t('commands.vault.integrityFailed', { configId, storeId })
    );
  }

  return new RemoteConfigUndecryptableError(
    t('commands.vault.undecryptableSession', {
      configId,
      detail,
      cmd: rdcCommand('vault enable', configName),
    })
  );
}

/** The error a failed renewal raises; see refreshDeviceToken for what it passes through. */
export function renewalFailure(
  configName: string,
  teamId: string | undefined,
  error: unknown,
  refusal: RemoteAuthError
): unknown {
  // A rotation revoked this device's token and left it no slot at the new generation (T10, F11).
  if (error instanceof RemoteTokenRefreshError && error.code === 'stale_cek_generation') {
    return new RemoteStaleSlotError({ cause: error }, configName);
  }
  if (error instanceof RemoteTokenRefreshError) return error;
  const e = error as { status?: unknown; code?: unknown } | null;
  if (e?.status === 403 && e.code === 'team_forbidden') {
    return new RemoteTeamForbiddenError(configName);
  }
  if (e?.status === 404 && e.code === 'team_not_found') {
    return new RemoteTeamNotFoundError(configName, teamId);
  }
  // The server answered the config request a moment ago, so a renewal that could not reach it is reported as the refusal it was meant to cure (never as unreachable: that would let a read serve the offline cache after a 401).
  if (isNetworkError(error)) return Object.assign(refusal, { cause: error });
  return error;
}

/**
 * Unwrap the config key (CEK) from the device's wrapped copy: the key the passkey secret and the
 * server secret derive opens it. A wrong slot secret (or a rotated CEK this device never re-wrapped
 * for) surfaces as an AES-GCM auth failure, translated here into the actionable re-enroll error.
 */
export async function unwrapDeviceCek(
  passkeySecretStr: string | null | undefined,
  serverSecret: Uint8Array,
  wrappedCek: string | undefined,
  configName: string,
  enrolledHere: () => Promise<boolean> = () => Promise.resolve(true)
) {
  if (!passkeySecretStr) {
    throw new RemotePasskeySecretMissingError(configName, await enrolledHere());
  }

  const wrappingKey = await deriveWrappingKey(fromBase64(passkeySecretStr), serverSecret);

  if (!wrappedCek) {
    throw new RemoteTokenExpiredError(configName);
  }

  try {
    return await cekUnwrap(wrappedCek, wrappingKey);
  } catch {
    throw new RemoteStaleSlotError(undefined, configName);
  }
}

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
