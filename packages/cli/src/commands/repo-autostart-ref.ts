/** What `repo admin autostart` does with the app that a person names: its machine, and the step behind switching it on. */

import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { type PlannedStep, planStep } from '../services/jobs/steps.js';
import { ValidationError } from '../utils/errors.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { resolveRepoRef } from '../utils/repo-target.js';

/**
 * Autostart is a DOCKER-only verb: it installs a systemd unit that mounts the repo
 * and runs its compose on boot. A kubernetes repo's workload is the cluster's job,
 * not systemd's, so refuse a cluster-placed ref with the reason. This inlines what
 * `assertDockerOnly` used to do from the (now dead) `--cluster` flag; the ref tells
 * us the placement, so the refusal is now based on what the repo IS rather than on
 * what the operator typed.
 */
export async function resolveAutostartRef(
  ref: string
): Promise<{ name: string; repoKey: string; machineName: string }> {
  const { name, repoKey, machineName, kubeCluster } = await resolveRepoRef(ref);
  if (kubeCluster) {
    throw new ValidationError(t('errors.cluster.dockerOnlyVerb', { verb: 'autostart' }));
  }
  return { name, repoKey, machineName };
}

/** After autostart is on for one app: whether the machine can start it by itself. */
export async function staysDownStep(machine: string, repoKey: string): Promise<PlannedStep> {
  const guid = (await configService.getRepository(repoKey))?.repositoryGuid;
  const datastore = await recordedDatastoreMount(repoKey);
  return planStep('warnWhatStaysDown', { machine, guid, datastore });
}
