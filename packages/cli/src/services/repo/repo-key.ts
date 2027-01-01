/**
 * The SSH key of a repository. The machine confines a session that logs in with it to that repository (repo-key-deployment.ts writes the line that does it). So every repository has one from its birth, and an older record without one gets it here.
 */

import { leafPointer } from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { t } from '../../i18n/index.js';
import { parseRepoRef } from '../../utils/config-schema.js';
import { debugLog } from '../../utils/debug.js';
import { ValidationError } from '../../utils/errors.js';
import { generateSSHKeyPair } from '../../utils/ssh-keygen.js';
import { configService } from '../config/config-resources.js';
import { repoKeysPlacedOn } from '../config/machine-gone-repos.js';
import { canConfirmConfigSave, confirmConfigSaved } from '../config/save-before-machine.js';
import { currentRequestConfig } from '../core/request-context.js';

/** The key pair for the record of a new repository. */
export function newRepoKey(): { sshPrivateKey: string; sshPublicKey: string } {
  const { privateKey, publicKey } = generateSSHKeyPair();
  return { sshPrivateKey: privateKey, sshPublicKey: publicKey };
}

/**
 * True when a run on a slice of the config was not handed this app. It can have a key then, and a new one would replace it. A slice carries
 * an app with all of its record, or not at all. A run that nobody watches carries nothing, so it never makes a key.
 */
function isWithheld(repoKey: string): boolean {
  const carried = currentRequestConfig()?.writeback?.pointers;
  if (!carried) return false;
  return !carried.has(leafPointer('repositories', parseRepoRef(repoKey).name));
}

/**
 * Gives a key to each of these records (`name:tag`) that has none, in one write of the config, and comes back once that is saved: no machine gets the public half of a key that is kept nowhere. Throws when it is not saved, and the records are then as they were. Whether the command can go on without is its own decision, so the refused write does not count as a failure of a served run.
 */
async function giveRepoKeys(repoKeys: readonly string[]): Promise<void> {
  const state = await configService.getResourceState();
  const repos = state.getRepositories();
  const before = repoKeys.flatMap((key) => {
    const record = repos[key];
    // Half a pair is not "none": the other half is somewhere, and a session of somebody may use it.
    const hasNone = record && !record.sshPrivateKey && !record.sshPublicKey;
    return hasNone && !isWithheld(key) ? [{ key, record }] : [];
  });
  if (before.length === 0) return;
  if (!canConfirmConfigSave()) throw new Error(t('errors.repoKey.noSave'));
  const scope = currentRequestConfig();
  const failureBefore = scope?.writeFailure;
  for (const { key, record } of before) repos[key] = { ...record, ...newRepoKey() };
  try {
    await state.setRepositories(repos);
  } catch (error) {
    for (const { key, record } of before) repos[key] = record;
    if (scope) scope.writeFailure = failureBefore;
    throw error;
  }
  await savedOrTakenBack(async () => {
    for (const { key, record } of before) repos[key] = record;
    await state.setRepositories(repos);
  });
}

/** The new keys leave the document of the run again when they are not saved: they would go along with its next change, and stop the run where nobody can save one. */
async function savedOrTakenBack(takeBack: () => Promise<void>): Promise<void> {
  try {
    await confirmConfigSaved();
  } catch (error) {
    await takeBack();
    debugLog(`the new keys were not saved: ${error}`);
    throw new Error(t('errors.repoKey.notSaved'), { cause: error });
  }
}

/** One in a cluster has no mount that a key could open: it is reached with the key of the machine and gets none. */
function isInCluster(config: RdcConfig, repoKey: string): boolean {
  const placement = config.resources?.repositories?.[parseRepoRef(repoKey).name]?.placement;
  return (
    placement !== undefined &&
    'datastore' in placement &&
    config.resources?.datastores?.[placement.datastore]?.cluster !== undefined
  );
}

/** Gives a key to the repository of this ref when it has none. */
export async function giveRepoKey(repoRef: string): Promise<void> {
  const config = await configService.getCurrent();
  const key = await configService.getRepositoryKey(repoRef);
  if (config && key && !isInCluster(config, key)) await giveRepoKeys([key]);
}

/** The same for all repositories on a machine. */
export async function giveKeysToReposOn(machineName: string): Promise<void> {
  const config = await configService.getCurrent();
  if (!config) return;
  await giveRepoKeys(
    repoKeysPlacedOn(config, machineName).filter((key) => !isInCluster(config, key))
  );
}

/**
 * Before a session under the name of a repository: the repository has a key afterwards, or the session is refused with the way to a shell of the machine.
 */
export async function requireRepoKey(repoRef: string, machineName: string): Promise<void> {
  let reason = '';
  try {
    await giveRepoKey(repoRef);
  } catch (error) {
    reason = error instanceof Error ? error.message : String(error);
  }
  if ((await configService.getRepository(repoRef))?.sshPrivateKey) return;
  throw new ValidationError(
    t('errors.repoKey.missing', {
      repository: repoRef,
      machine: machineName,
      reason: reason || t('errors.repoKey.notHere'),
    })
  );
}
