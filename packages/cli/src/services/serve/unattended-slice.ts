/**
 * The configs an unattended run opens (PLAN-config-unlock-security Design E6-E7, box E12 clause 2).
 *
 * An unattended run holds an approved slice payload (shared config-crypto/unattended-slice.ts), sealed to this
 * executor's encryption key (a window) or to a machine's key file (a machine key): per config, the leaf keys of the
 * approved machines and repositories, the version they were cut from, and the policy keys of the config's own record
 * and the org-level config's. Never the CEK or a content key.
 *
 * Each config the account serves for the slice (`GET /portal/executor-slices/:id/configs`) is opened with
 * `selectiveDecryptSlice` and the payload's slice for that config id; a config the payload carries no slice for is
 * skipped, never opened another way. Its policy comes from the records, each opened with the payload's policy key for
 * its pointer, so the run is judged by the policy the owners sealed. A write in the run applies to the run's own
 * document (sliced-config.ts `SliceIntentRecorder`) and is never pushed: no key in the slice could seal a push.
 */

import {
  type EncryptedConfigPayload,
  fromBase64,
  importAesKey,
  importRunSlicePolicyKey,
  selectiveDecryptSlice,
  type UnattendedConfigSlice,
  type UnattendedSlicePayload,
} from '@rediacc/shared/config-crypto';
import { fullConfigToRdcConfig } from '@rediacc/shared/config-crypto/rotation';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import {
  loadEffectivePolicy,
  memoryPolicyHighWater,
  type PolicyHighWater,
  type PolicyPointer,
  parsePolicyRecordField,
} from '../config/policy-record.js';
import { SliceIntentRecorder } from './sliced-config.js';
import { type ExecutorAccountOptions, fetchSliceConfigs } from './unattended-account.js';

/** One config an unattended slice opened. */
export interface OpenedConfig {
  configId: string;
  teamId: string | null;
  config: RdcConfig;
}

/** A run's slice names no policy key for a record that applies to it: nothing about the config could be judged. */
export class SlicePolicyKeyMissing extends Error {
  constructor(configId: string) {
    super(
      `The approved unattended slice carries no policy key for config ${configId}, whose policy applies to it; a user approves a new slice.`
    );
    this.name = 'SlicePolicyKeyMissing';
  }
}

/** Whether `machine` is one of the machines the slice was approved for. */
export function sliceAdmitsMachine(payload: UnattendedSlicePayload, machine: string): boolean {
  return payload.scope.machines.includes(machine);
}

function sliceFor(
  payload: UnattendedSlicePayload,
  storeId: string,
  configId: string,
  teamId: string | null
): UnattendedConfigSlice | undefined {
  return payload.configs.find(
    (entry) =>
      entry.slice.storeId === storeId &&
      entry.slice.configId === configId &&
      (entry.slice.teamId ?? null) === teamId
  );
}

/**
 * Open every config the account serves for `sliceId` that the payload carries a slice for, each bound to its store,
 * config and team, carrying the policy its records give, and holding a write-intent recorder in place of a writeback.
 * A revoked or expired slice throws the account's 410 (`AccountCallError`).
 */
export async function openSliceConfigs(
  account: ExecutorAccountOptions,
  sliceId: string,
  payload: UnattendedSlicePayload,
  highWater: PolicyHighWater = memoryPolicyHighWater()
): Promise<OpenedConfig[]> {
  const served = await fetchSliceConfigs(account, sliceId);
  const orgConfigId =
    served.configs.find((c) => c.envelope.teamId === null)?.envelope.configId ?? null;
  const recordOf = (configId: string, teamId: string | null) => {
    const entry = served.configs.find(
      (c) => c.envelope.configId === configId && c.envelope.teamId === teamId
    );
    return Promise.resolve(entry ? parsePolicyRecordField(entry.policy ?? null) : null);
  };
  const opened: OpenedConfig[] = [];
  for (const pulled of served.configs) {
    const { configId, teamId, version } = pulled.envelope;
    const entry = sliceFor(payload, served.storeId, configId, teamId);
    // The org-level config rides for its policy record; without a slice of its own it is never opened.
    if (!entry) continue;
    const binding = { storeId: served.storeId, configId, teamId };
    const decrypted = await selectiveDecryptSlice(
      {
        envelope: pulled.envelope as unknown as EncryptedConfigPayload['envelope'],
        encryptedBlob: pulled.configData,
        hmac: pulled.hmac ?? null,
      },
      entry.slice,
      await importAesKey(fromBase64(pulled.sdk_derived)),
      binding
    );
    const effective = await loadEffectivePolicy({
      storeId: served.storeId,
      config: { configId, teamId },
      pulled: parsePolicyRecordField(pulled.policy ?? null),
      orgConfigId,
      fetchRecord: recordOf,
      key: (pointer: PolicyPointer) => {
        const key = entry.policy.find(
          (k) => k.configId === pointer.configId && k.teamId === pointer.teamId
        );
        return key
          ? importRunSlicePolicyKey(key)
          : Promise.reject(new SlicePolicyKeyMissing(pointer.configId));
      },
      highWater,
    });
    const base: RdcConfig = { ...fullConfigToRdcConfig(decrypted), version };
    const recorder = new SliceIntentRecorder(base, binding, entry.baseVersion, effective);
    opened.push({ configId, teamId, config: recorder.config });
  }
  return opened;
}
