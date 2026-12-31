/**
 * `rdc repo canary`, release-ladder rung 2 (spec 05 §2) as MANAGED STATE on the
 * repo (R2-F17 / spec §4.4): exactly ONE canary per repo, so every leaf is keyed
 * by the repo REF and the canary's name is derived from it. Every release-class
 * mutation first takes the rung-0 group snapshot (universal undo). Orchestration
 * lives in services/cluster/repo-release.ts.
 *
 * `canary` is a PURE GROUP (no bare action): `create` is a real subcommand. That
 * is what dissolves bug #37, an actionable parent binds its own options even
 * when they trail a subcommand, which is why the old bare form had to spell its
 * weight `--initial-weight` to keep out of `canary weight`'s way. With no parent
 * options left there is no collision to carry, and the flag is `--weight` again.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import type { CanarySet } from '@rediacc/shared/config-schema';
import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { controlDatastoreMount } from '../services/cluster/cluster-kube.js';
import { namespaceOfApp, resolveExecutionTarget } from '../services/cluster/cluster-target.js';
import {
  canariesOf,
  canarySetNameFor,
  listCanaries,
  namespaceOfCanary,
  renderCanaryOverlay,
} from '../services/cluster/repo-release.js';
import { dispatch } from '../services/cluster/repo-replicate.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import { pendingExitCode, runCommandJob } from '../services/jobs/command-job.js';
import { bindStepHandler, planStep } from '../services/jobs/steps.js';
import { jsonParam, str } from '../services/jobs/steps-support.js';
import { notFound } from '../utils/cli-exit-error.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { renderLocalExecutionFailure } from '../utils/local-execution-failures.js';
import { resolveRepoRef } from '../utils/repo-target.js';

function assertWeight(weight: number): void {
  if (!Number.isInteger(weight) || weight < 0 || weight > 100) {
    throw new Error(`--weight must be an integer 0..100, got "${weight}".`);
  }
}

/**
 * Rung 0 is the job: the release-undo GROUP snapshot of the cluster's datastores, taken on the control machine. The
 * overlay apply and the record of the managed set are the `recordCanary` step, so a ticket handed back early records
 * a canary only once its overlay is live, and an apply that fails leaves nothing recorded. Both `canary create` and
 * `canary weight` run this shape; `set` is the canary the step applies and records.
 */
async function runCanaryRelease(
  verb: 'repo canary create' | 'repo canary weight',
  set: CanarySet,
  setName: string,
  control: string,
  debug: boolean | undefined
): Promise<void> {
  outputService.info(`  rung 0: group snapshot ${set.undoSnapshot} of cluster "${set.cluster}"...`);
  const outcome = await runCommandJob(
    verb,
    {
      functionName: 'datastore_snapshot_create',
      machineName: control,
      params: { group: set.cluster, snapshot: set.undoSnapshot },
      debug,
    },
    [planStep('recordCanary', { set: setName, canary: JSON.stringify(set) })]
  );
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
    return;
  }
  if (!outcome.result.success) {
    renderLocalExecutionFailure(
      outcome.result,
      `Replica step "datastore_snapshot_create" failed on ${control}: ${outcome.result.error ?? DEFAULTS.CLOUD.UNKNOWN_ERROR}`
    );
  }
}

/** The `recordCanary` step: render and apply the overlay through the control node, then record the managed set. */
bindStepHandler('recordCanary', async ({ machine, params }) => {
  const setName = str(params, 'set');
  const set = jsonParam<CanarySet>(params, 'canary');
  const namespace = namespaceOfCanary(set);
  await dispatch('kube_apply', machine, {
    mount_path: controlDatastoreMount(set.cluster),
    namespace,
    manifest: renderCanaryOverlay({
      repo: set.repo,
      namespace,
      service: set.service,
      image: set.image,
      port: set.port,
      weight: set.weight,
      replicas: set.replicas,
    }),
    name: `canary-${setName}.yaml`,
    cluster: set.cluster,
  });
  await configService.setStateBucket('canaries', { ...(await listCanaries()), [setName]: set });
  outputService.success(
    set.updatedAt
      ? `Canary "${setName}" weight -> ${set.weight}% (router applies it on its refresh tick).`
      : `Canary "${setName}" live at ${set.weight}% on SHARED data (expand-contract schema discipline is the app's burden). Flip: "rdc repo canary weight ${set.repo} --weight <n>"; undo snapshot: ${set.undoSnapshot}.`
  );
});

/** What kubectl prints for each object it has deleted. */
const DELETED = /"[^"]+" deleted\b/;

/**
 * The `forgetCanary` step: the overlay is gone, so the managed set is forgotten. One of an earlier rdc says only the name of its app, and
 * where nothing was found under that name it can run elsewhere: its record stays.
 */
bindStepHandler('forgetCanary', async ({ params, output }) => {
  const setName = str(params, 'set');
  const set = (await listCanaries())[setName];
  if (set && !set.repoGuid && !DELETED.test(output ?? '')) {
    outputService.warn(
      t('commands.repo.canary.remove.notFound', { set: setName, namespace: namespaceOfCanary(set) })
    );
    setExitCode(1);
    return;
  }
  const rest = Object.fromEntries(
    Object.entries(await listCanaries()).filter(([name]) => name !== setName)
  );
  await configService.setStateBucket('canaries', rest);
  outputService.success(
    `Canary "${setName}" removed; the stable Service serves 100% again. Undo snapshots retained.`
  );
});

async function createCanary(options: {
  repo: string;
  cluster: string;
  image: string;
  port: number;
  weight: number;
  service?: string;
  replicas?: number;
  debug?: boolean;
}): Promise<void> {
  assertWeight(options.weight);
  const setName = canarySetNameFor(options.repo);
  if ((await canariesOf(options.repo)).length > 0) {
    throw new Error(
      `Repository "${options.repo}" already has a canary. Change its split with ` +
        `"rdc repo canary weight ${options.repo} --weight <n>", or remove it first.`
    );
  }
  // The records stand under the name of the app, which can mean another app by now. Its canary runs on, and this record alone removes it.
  if ((await listCanaries())[setName]) {
    throw new Error(t('commands.repo.canary.nameHeld', { set: setName, repo: options.repo }));
  }
  const repoGuid = await namespaceOfApp(options.repo);
  const { machineName: control } = await resolveExecutionTarget({ cluster: options.cluster });
  const now = Date.now();
  const set: CanarySet = {
    repo: options.repo,
    repoGuid,
    cluster: options.cluster,
    service: options.service ?? options.repo,
    image: options.image,
    port: options.port,
    replicas: options.replicas ?? 1,
    weight: options.weight,
    undoSnapshot: `release-undo-${now}`,
    createdAt: new Date(now).toISOString(),
  };
  await runCanaryRelease('repo canary create', set, setName, control, options.debug);
}

async function setCanaryWeight(
  repoKey: string,
  weight: number,
  debug: boolean | undefined
): Promise<void> {
  assertWeight(weight);
  // With two, the one under the name that was typed.
  const [own] = await canariesOf(repoKey);
  if (!own) {
    throw new Error(
      `Repository "${repoKey}" has no canary. See "rdc repo canary status ${repoKey}".`
    );
  }
  const [setName, set] = own;
  const { machineName: control } = await resolveExecutionTarget({ cluster: set.cluster });
  const now = Date.now();
  const updated: CanarySet = {
    ...set,
    weight,
    undoSnapshot: `release-undo-${now}`,
    updatedAt: new Date(now).toISOString(),
  };
  await runCanaryRelease('repo canary weight', updated, setName, control, debug);
}

/** Every canary of the repository, one after the other. */
async function removeCanaries(repoKey: string, debug: boolean | undefined): Promise<void> {
  const own = await canariesOf(repoKey);
  if (own.length === 0) {
    outputService.success(`Repository "${repoKey}" has no canary; nothing to remove.`);
  }
  for (const [at, [name, set]] of own.entries()) {
    if (await removeCanary(name, set, debug)) continue;
    const left = own.slice(at + 1).map(([other]) => other);
    if (left.length > 0) {
      outputService.warn(
        t('commands.repo.canary.remove.left', { sets: left.join(', '), repository: repoKey })
      );
    }
    return;
  }
}

/**
 * Remove a canary: delete its label-scoped overlay on the control node, then forget the state (the step).
 *
 * @returns whether it is gone. It is not while the job goes on, or when it failed.
 */
async function removeCanary(
  setName: string,
  set: CanarySet,
  debug: boolean | undefined
): Promise<boolean> {
  const { machineName: control } = await resolveExecutionTarget({ cluster: set.cluster });
  const outcome = await runCommandJob(
    'repo canary remove',
    {
      functionName: 'kube_delete',
      machineName: control,
      params: {
        mount_path: controlDatastoreMount(set.cluster),
        namespace: namespaceOfCanary(set),
        replica_set: setName,
      },
      debug,
      captureOutput: true,
    },
    [planStep('forgetCanary', { set: setName })]
  );
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
    return false;
  }
  if (!outcome.result.success) {
    renderLocalExecutionFailure(
      outcome.result,
      `remove: kube_delete on ${control} failed: ${outcome.result.error ?? DEFAULTS.CLOUD.UNKNOWN_ERROR}`
    );
  }
  return outcome.result.success;
}

/**
 * Resolve a ref to the cluster canary needs. A canary is a weighted traffic
 * split across two k8s Deployments; a docker-placed repo has no router to split
 * on, so refuse it here (exit 2) rather than downstream.
 */
async function resolveClusterRepo(
  ref: string,
  options: { readOnly?: boolean } = {}
): Promise<{ repoKey: string; cluster: string }> {
  const { repoKey, kubeCluster } = await resolveRepoRef(ref, options);
  if (!kubeCluster) {
    throw new ValidationError(t('errors.repo.canaryNeedsCluster', { ref: repoKey }));
  }
  return { repoKey, cluster: kubeCluster };
}

export function registerRepoCanaryCommands(repo: Command): void {
  const canary = repo
    .command('canary')
    .summary(t('commands.repo.canary.descriptionShort'))
    .description(t('commands.repo.canary.description'));

  canary
    .command('create')
    .summary(t('commands.repo.canary.create.descriptionShort'))
    .description(t('commands.repo.canary.create.description'))
    .argument('<ref>', t('options.repoRef'))
    .requiredOption('--image <image>', t('commands.repo.canary.imageOption'))
    .requiredOption('--port <port>', t('commands.repo.canary.portOption'))
    .requiredOption('--weight <percent>', t('commands.repo.canary.weightOption'))
    .option('--service <name>', t('commands.repo.canary.serviceOption'))
    .option('--replicas <n>', t('commands.repo.canary.replicasOption'))
    .option('--debug', t('options.debug'))
    .action(
      async (
        ref: string,
        options: {
          image: string;
          port: string;
          weight: string;
          service?: string;
          replicas?: string;
          debug?: boolean;
        }
      ) => {
        try {
          const { repoKey, cluster } = await resolveClusterRepo(ref);
          await createCanary({
            repo: repoKey,
            cluster,
            image: options.image,
            port: Number(options.port),
            weight: Number(options.weight),
            service: options.service,
            replicas: options.replicas ? Number(options.replicas) : undefined,
            debug: options.debug,
          });
        } catch (error) {
          handleError(error);
        }
      }
    );

  canary
    .command('status')
    .summary(t('commands.repo.canary.status.descriptionShort'))
    .description(t('commands.repo.canary.status.description'))
    .argument('<ref>', t('options.repoRef'))
    .action(async (ref: string) => {
      try {
        const { repoKey } = await resolveRepoRef(ref, { readOnly: true });
        const own = await canariesOf(repoKey);
        if (own.length === 0) {
          throw notFound(`repository "${repoKey}" has no canary.`, {
            details: [
              `create one with "rdc repo canary create ${repoKey} --image <i> --port <p> --weight <n>"`,
            ],
          });
        }
        outputService.print(Object.fromEntries(own), getOutputFormat());
      } catch (error) {
        handleError(error);
      }
    });

  canary
    .command('weight')
    .summary(t('commands.repo.canary.weight.descriptionShort'))
    .description(t('commands.repo.canary.weight.description'))
    .argument('<ref>', t('options.repoRef'))
    .requiredOption('--weight <percent>', t('commands.repo.canary.weightOption'))
    .option('--debug', t('options.debug'))
    .action(async (ref: string, options: { weight: string; debug?: boolean }) => {
      try {
        const { repoKey } = await resolveRepoRef(ref);
        await setCanaryWeight(repoKey, Number(options.weight), options.debug);
      } catch (error) {
        handleError(error);
      }
    });

  canary
    .command('remove')
    .summary(t('commands.repo.canary.remove.descriptionShort'))
    .description(t('commands.repo.canary.remove.description'))
    .argument('<ref>', t('options.repoRef'))
    .option('--debug', t('options.debug'))
    .action(async (ref: string, options: { debug?: boolean }) => {
      try {
        const { repoKey } = await resolveRepoRef(ref);
        await removeCanaries(repoKey, options.debug);
      } catch (error) {
        handleError(error);
      }
    });
}
