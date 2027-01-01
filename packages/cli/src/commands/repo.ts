import { Command } from 'commander';
import { t } from '../i18n/index.js';
import { canariesOf } from '../services/cluster/repo-release.js';
import { replicaSetsOf } from '../services/cluster/repo-replicate.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { parseCapturedJson } from '../services/executor/renet-output.js';
import type { ExecuteResult } from '../services/executor/types.js';
import { bindStepHandler, planStep } from '../services/jobs/steps.js';
import type { CutStop } from '../services/repo/deleted-contract.js';
import { machineOf } from '../services/repo/machine-of.js';
import {
  type OpenMoves,
  openMovesOf,
  sayCutStop,
  whyNotThere,
} from '../services/repo/open-moves.js';
import { deployRepoKeyIfNeeded } from '../services/repo/repo-key-deployment.js';
import { isAgentEnvironment } from '../utils/agent-guard.js';
import { oneOf, rulesOn } from '../utils/command-rules.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { assertNoCheckpoint } from '../utils/no-checkpoint.js';
import { omitKey } from '../utils/omit-key.js';
import { executeRepoFunction, recordedDatastoreMount } from '../utils/repo-executor.js';
import { resolveRepoRef } from '../utils/repo-target.js';
import { askLineageBeforeStart } from './ask-lineage.js';
import { enrichJobs, jobsOfStatusRecord, runningJobLines } from './machine/status.js';
import { createRepoAdminCommand } from './repo-admin.js';
import { registerRepoAdminOrphan } from './repo-admin-orphan.js';
import { registerRepoBackupCommands } from './repo-backup.js';
import { handleDownAll, handleRepoList, handleUpAll } from './repo-batch-utils.js';
import { registerRepoBranchingCommands } from './repo-branching.js';
import { registerRepoCanaryCommands } from './repo-canary.js';
import { registerRepoCatCommand } from './repo-cat.js';
import { registerRepoContainerCommands } from './repo-container.js';
import { registerRepoCreateDeleteCommands } from './repo-create-delete.js';
import { registerRepoDeletedCommands } from './repo-deleted.js';
import { registerRepoDiffCommand } from './repo-diff.js';
import { stoppedAsPushed } from './repo-down-pushed.js';
import {
  readAutostart,
  readOrderNotNoted,
  warnOfAutostart,
  warnOfOrderNotNoted,
} from './repo-down-said.js';
import { registerRepoExactBrowseCommand } from './repo-exact-browse.js';
import { registerExtendedRepoCommands } from './repo-extended.js';
import { registerRepoFlowsCommands } from './repo-flows.js';
import { registerRepoForkCommand } from './repo-fork.js';
import {
  type FreezeStatus,
  freezeLine,
  type RouteHoldStatus,
  type RouteSwitchStatus,
  registerRepoFreezeCommands,
  routeHoldLine,
  routeSwitchLine,
} from './repo-freeze.js';
import { registerRepoGpuCommands } from './repo-gpu.js';
import { registerRepoHealthCommand } from './repo-health.js';
import { registerRepoImportCheckCommand } from './repo-import-check.js';
import { printRepoResult } from './repo-job-outcome.js';
import { registerRepoMaintenanceCommands } from './repo-maintenance.js';
import { registerRepoMigrateCommand } from './repo-migrate.js';
import { registerRepoOwnPortCommand } from './repo-own-port.js';
import { registerRepoPermissionCommands } from './repo-permission.js';
import { registerRepoRepairCommand } from './repo-repair.js';
import { registerRepoReplicateCommands } from './repo-replicate.js';
import { registerRepoSecretCommands } from './repo-secret.js';
import { registerRepoSyncCommands } from './repo-sync.js';
import { registerRepoTunnelCommand } from './repo-tunnel.js';
import { registerRepoUndeleteCommand } from './repo-undelete.js';
import { takeBackParams } from './repo-up-take-back.js';

interface RepoUpSingleOptions {
  /** Commander sets this false when `--no-start` is passed (mount/prepare only). */
  start?: boolean;
  skipCheckpoint?: boolean;
  tls?: boolean;
  /** The old copy that runs in the place of the app. */
  takeNetworkBack?: string;
  /** Commander sets this false when `--no-wait` is passed. */
  wait?: boolean;
  dryRun?: boolean;
  debug?: boolean;
  skipRouterRestart?: boolean;
}

async function handleSingleRepoUp(ref: string, options: RepoUpSingleOptions): Promise<void> {
  const { name, repoKey, machineName, kubeCluster } = await resolveRepoRef(ref);

  // `--no-start` folds the retired `repo mount`: LUKS open / PV generation without running the Rediaccfile up() steps.
  const noStart = options.start === false;

  const params: Record<string, unknown> = {};
  if (options.skipCheckpoint) params.skip_checkpoint = true;
  if (options.tls) params.tls = true;
  if (options.wait === false) params.detach = true;

  // #39: tell renet the runtime explicitly for a cluster-placed repo. renet honors `runtime` as an assertion (values kube|docker): if the caller says kube but the on-datastore descriptor resolves docker, it errors instead of silently falling to the docker arm (the empty-manifests bug B1 caught). The runtime is derived from placement, so a k8s repo can never guess wrong.
  if (kubeCluster) params.runtime = 'kube';

  if (options.dryRun) {
    const repo = await configService.getRepository(repoKey);
    outputService.print(
      {
        dryRun: true,
        repository: name,
        machine: machineName,
        guid: repo?.repositoryGuid,
        action: noStart ? 'mount' : 'up',
        params,
      },
      getOutputFormat()
    );
    return;
  }

  const functionName = noStart ? 'repository_mount' : 'repository_up';
  const messages = noStart
    ? {
        starting: t('commands.repo.mount.starting', { repository: ref, machine: machineName }),
        completed: t('commands.repo.mount.completed'),
        failed: t('commands.repo.mount.failed'),
      }
    : {
        starting: t('commands.repo.up.starting', { repository: ref, machine: machineName }),
        completed: t('commands.repo.up.completed'),
        failed: t('commands.repo.up.failed'),
      };

  // deployRepoKeyIfNeeded + postRepoUpTasks (per-repo SSH key + DNS) are docker up() concepts: skip them for a mount-only (--no-start) run and for cluster repos (which route DNS via the cluster wildcard and inject KUBECONFIG through the renet dual-runtime path).
  const dockerUp = !kubeCluster && !noStart;
  if (dockerUp) {
    await deployRepoKeyIfNeeded(repoKey, machineName);
  }
  await askLineageBeforeStart(repoKey, machineName);
  if (!noStart) {
    Object.assign(params, await takeBackParams(repoKey, machineName, options.takeNetworkBack));
  }
  // The DNS, certificate and URL steps ride the job's ticket and run once the containers are up (PLAN-detached-jobs J4).
  const result = await executeRepoFunction(
    functionName,
    repoKey,
    machineName,
    params,
    {
      ...options,
      kubeCluster,
      job: {
        verb: 'repo up',
        steps: dockerUp
          ? [planStep('postRepoUpTasks', { repo: repoKey, machine: machineName })]
          : [],
      },
    },
    messages
  );
  // A failure printed its own error envelope, and a job handed back as a ticket has deployed nothing yet.
  if (!result.success || result.state === 'running') return;
  const deployed = await configService.getRepository(repoKey);
  printRepoResult({
    repository: repoKey,
    repositoryGuid: deployed?.repositoryGuid,
    machine: machineName,
    action: noStart ? 'mount' : 'up',
  });
}

// executeRepoFunction imported from ../utils/repo-executor.js

/** The record with the name of the app beside its id, there and at its jobs. The machine knows the id only. */
function withAppName(record: unknown, repository: string): unknown {
  if (!record || typeof record !== 'object' || Array.isArray(record) || !repository) return record;
  const jobs = jobsOfStatusRecord(record);
  return {
    ...record,
    repository,
    ...(jobs.length > 0 && { jobs: enrichJobs(jobs, () => repository) }),
  };
}

/**
 * Print what `repository_status` reported, as data on stdout in every output format (the record is structured, so a table would only say less). Renet's text is passed through untouched when it is not JSON.
 */
export function printRepoStatusRecord(stdout: string | undefined, repoName: string): void {
  if (!stdout?.trim()) return;
  let record: unknown;
  try {
    record = parseCapturedJson<unknown>(stdout);
  } catch {
    outputService.print(stdout.trimEnd());
    return;
  }
  const format = getOutputFormat();
  outputService.print(withAppName(record, repoName), format === 'table' ? 'json' : format);
  // The jobs on this repo's GUID ride in the record (JSON output carries them as is); the text view adds the attach rows.
  if (format !== 'table') return;
  // A write freeze and a route switch ride in the record too (renet `freeze`, `route_switch`); the text view names each in one line.
  for (const line of statusStateLines(record)) outputService.info(line);
  const [header, ...rows] = runningJobLines(jobsOfStatusRecord(record), () => repoName);
  if (header) {
    outputService.info(`\n${header}`);
    for (const row of rows) outputService.info(row);
  }
}

/** The lines of a `repository_status` record about an unfinished move, a freeze, a hold and a route switch, empty when the repository is in none. */
export function statusStateLines(record: unknown): string[] {
  if (!record || typeof record !== 'object') return [];
  const {
    freeze,
    route_hold: routeHold,
    route_switch: routeSwitch,
    unfinished_moves: moves,
    unfinished_moves_unknown: unknown,
  } = record as {
    freeze?: FreezeStatus;
    route_hold?: RouteHoldStatus;
    route_switch?: RouteSwitchStatus;
    unfinished_moves?: OpenMoves['open'];
    unfinished_moves_unknown?: OpenMoves['unknown'];
  };
  const lines: string[] = [...new Set((moves ?? []).map(({ text }) => text))];
  if (unknown) lines.push(unknown.text);
  if (freeze?.frozen) lines.push(freezeLine(freeze));
  if (routeHold?.held) lines.push(routeHoldLine(routeHold));
  if (routeSwitch?.parent_guid) lines.push(routeSwitchLine(routeSwitch));
  return lines;
}

/** What the machine of the status says itself, and what the machine says that the family is on its way from. */
async function movesOfStatus(record: Record<string, unknown>, name: string): Promise<OpenMoves> {
  const cuts = Array.isArray(record.cut_moves) ? (record.cut_moves as CutStop[]) : [];
  const home = cuts.length > 0 ? await homeOf(name) : undefined;
  const here = home ? await Promise.all(cuts.map((cut) => sayCutStop(cut, home))) : [];
  const { open, unknown } = await openMovesOf(name);
  return { open: [...here, ...open], ...(unknown && { unknown }) };
}

const homeOf = async (name: string): Promise<string | undefined> =>
  machineOf((await configService.getRepository(name))?.placement);

/** The record of a status with the moves of the family that are not complete. A record that is no JSON stays as it is. */
export async function withOpenMoves(
  output: string | undefined,
  name: string
): Promise<string | undefined> {
  const record = recordIn(output);
  if (!record || name === '') return output;
  const { open, unknown } = await movesOfStatus(record, name);
  return JSON.stringify({
    ...omitKey(record, 'cut_moves'),
    ...(open.length > 0 && { unfinished_moves: open }),
    ...(unknown && { unfinished_moves_unknown: unknown }),
  });
}

function recordIn(output: string | undefined): Record<string, unknown> | undefined {
  try {
    const record = parseCapturedJson<unknown>(output);
    const isRecord = typeof record === 'object' && record !== null && !Array.isArray(record);
    return isRecord ? (record as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** Throws the refusal that names the open move, in the place of the words of a machine that has no such disk. */
async function refuseNotThere(
  { error, stderr, stdout }: ExecuteResult,
  { name, repoKey, machineName }: { name: string; repoKey: string; machineName: string }
): Promise<undefined> {
  const guid = (await configService.getRepository(repoKey))?.repositoryGuid;
  if (!guid) return undefined;
  const datastore = await recordedDatastoreMount(repoKey);
  const missing = { guid, machine: machineName, ...(datastore !== undefined && { datastore }) };
  const refusal = await whyNotThere(name, missing, [error, stderr, stdout].join('\n'));
  if (refusal) throw refusal;
  return undefined;
}

/** The success step of `repo status`: print the record the job captured. */
bindStepHandler('printRepoStatus', async ({ output, params }) => {
  const name = typeof params.name === 'string' ? params.name : '';
  printRepoStatusRecord(await withOpenMoves(output, name), name);
  return Promise.resolve();
});

export function registerRepoCommands(program: Command): void {
  const repo = program
    .command('repo')
    .summary(t('commands.repo.descriptionShort'))
    .description(t('commands.repo.description'));

  repo.addHelpText(
    'after',
    `\n${t('help.examples')}\n  $ rdc repo create my-app --machine server-1 --size 5G   ${t('help.repo.create')}\n  $ rdc repo up my-app                                      ${t('help.repo.up')}\n  $ rdc repo down my-app                                    ${t('help.repo.down')}\n  $ rdc repo fork my-app --tag test                        ${t('help.repo.fork')}\n`
  );

  if (isAgentEnvironment() || process.argv.includes('--help-all')) {
    repo.addHelpText('after', t('help.repo.keyConcepts'));
  }

  registerRepoImportCheckCommand(repo);
  registerRepoCreateDeleteCommands(repo);
  registerRepoDeletedCommands(repo);
  registerRepoUndeleteCommand(repo);
  registerRepoOwnPortCommand(repo);

  // repo up [ref], positional ref (single), or --all --machine <m> (batch).
  repo
    .command('up')
    .summary(t('commands.repo.up.descriptionShort'))
    .description(t('commands.repo.up.description'))
    .argument('[ref]', t('options.repoRef'))
    .option('--no-start', t('commands.repo.up.noStartOption'))
    .option('--skip-checkpoint', t('commands.repo.up.skipCheckpointOption'))
    .option('--tls', t('commands.repo.up.tlsOption'))
    .option('--take-network-back <copy>', t('commands.repo.up.optionTakeNetworkBack'))
    .option('--no-wait', t('commands.repo.up.noWaitOption'))
    .option('--all', t('commands.repo.up.allOption'))
    .option('-m, --machine <name>', t('commands.repo.batchMachineOption'))
    .option('--include-forks', t('commands.repo.upAll.includeForksOption'))
    .option('--parallel', t('commands.repo.upAll.parallelOption'))
    .option('--concurrency <n>', t('commands.repo.upAll.concurrencyOption'), '3')
    .option('-y, --yes', t('commands.repo.yesOption'))
    .option('--debug', t('options.debug'))
    .option('--skip-router-restart', t('options.skipRouterRestart'))
    .option('--dry-run', t('options.dryRun'))
    .action(
      async (
        ref: string | undefined,
        options: RepoUpSingleOptions & {
          all?: boolean;
          machine?: string;
          includeForks?: boolean;
          parallel?: boolean;
          concurrency?: string;
          yes?: boolean;
        }
      ) => {
        try {
          if (ref) {
            if (options.all || options.machine) {
              throw new ValidationError(t('commands.repo.batchRefConflict', { verb: 'up' }));
            }
            await handleSingleRepoUp(ref, options);
          } else {
            if (!options.all) {
              throw new ValidationError(t('commands.repo.batchNeedRefOrAll', { verb: 'up' }));
            }
            if (!options.machine) {
              throw new ValidationError(t('commands.repo.batchAllNeedsMachine', { verb: 'up' }));
            }
            await handleUpAll(options);
          }
        } catch (error) {
          handleError(error);
        }
      }
    );

  // repo down [ref], positional ref (single), or --all --machine <m> (batch).
  repo
    .command('down')
    .summary(t('commands.repo.down.descriptionShort'))
    .description(t('commands.repo.down.description'))
    .argument('[ref]', t('options.repoRef'))
    .option('--unmount', t('commands.repo.down.unmountOption'))
    .option('--checkpoint', t('commands.repo.down.checkpointOption'))
    .option('--all', t('commands.repo.down.allOption'))
    .option('-m, --machine <name>', t('commands.repo.batchMachineOption'))
    .option('-y, --yes', t('commands.repo.yesOption'))
    .option('--debug', t('options.debug'))
    .option('--skip-router-restart', t('options.skipRouterRestart'))
    .option('--dry-run', t('options.dryRun'))
    .action(
      async (
        ref: string | undefined,
        options: {
          unmount?: boolean;
          checkpoint?: boolean;
          all?: boolean;
          machine?: string;
          yes?: boolean;
          debug?: boolean;
          skipRouterRestart?: boolean;
          dryRun?: boolean;
        }
      ) => {
        try {
          assertNoCheckpoint(options.checkpoint);
          if (ref) {
            if (options.all || options.machine) {
              throw new ValidationError(t('commands.repo.batchRefConflict', { verb: 'down' }));
            }
            // A copy that a push left on another machine stops there alone.
            if (await stoppedAsPushed(ref, options)) return;
            const { name, repoKey, machineName, kubeCluster } = await resolveRepoRef(ref);

            const params: Record<string, unknown> = {};
            if (options.unmount) params.unmount = true;

            if (options.dryRun) {
              const repo = await configService.getRepository(repoKey);
              outputService.print(
                {
                  dryRun: true,
                  repository: name,
                  machine: machineName,
                  guid: repo?.repositoryGuid,
                  params,
                },
                getOutputFormat()
              );
              return;
            }

            const result = await executeRepoFunction(
              'repository_down',
              repoKey,
              machineName,
              params,
              { ...options, kubeCluster, job: { verb: 'repo down', steps: [] } },
              {
                starting: t('commands.repo.down.starting', {
                  repository: ref,
                  machine: machineName,
                }),
                completed: t('commands.repo.down.completed'),
                failed: t('commands.repo.down.failed'),
              }
            );
            const lost = await warnOfOrderNotNoted(readOrderNotNoted(result.stdout), machineName);
            if (!result.success || result.state === 'running') return;
            const autostart = readAutostart(result.stdout);
            warnOfAutostart({ ref: name, machine: machineName }, autostart);
            const stopped = await configService.getRepository(repoKey);
            printRepoResult({
              repository: repoKey,
              repositoryGuid: stopped?.repositoryGuid,
              machine: machineName,
              action: options.unmount ? 'unmount' : 'down',
              answer: { ...(autostart !== undefined && { autostart }), ...lost },
            });
          } else {
            if (!options.all) {
              throw new ValidationError(t('commands.repo.batchNeedRefOrAll', { verb: 'down' }));
            }
            if (!options.machine) {
              throw new ValidationError(t('commands.repo.batchAllNeedsMachine', { verb: 'down' }));
            }
            await handleDownAll(options);
          }
        } catch (error) {
          handleError(error);
        }
      }
    );

  // repo status <ref>
  repo
    .command('status')
    .summary(t('commands.repo.status.descriptionShort'))
    .description(t('commands.repo.status.description'))
    .argument('<ref>', t('options.repoRef'))
    .option('--debug', t('options.debug'))
    .option('--skip-router-restart', t('options.skipRouterRestart'))
    .action(
      async (
        ref: string,
        options: {
          debug?: boolean;
          skipRouterRestart?: boolean;
        }
      ) => {
        try {
          // Read-only: derive the machine, skip step 5's remote round-trip.
          const { name, repoKey, machineName, kubeCluster } = await resolveRepoRef(ref, {
            readOnly: true,
          });
          const result = await executeRepoFunction(
            'repository_status',
            repoKey,
            machineName,
            {},
            // captureOutput: the repo record IS the answer. The step detector drops it, so a local `repo status` printed nothing even with `-o json` while the proxied one (which streams renet's output) printed the record.
            {
              ...options,
              kubeCluster,
              captureOutput: true,
              onFailure: (failed) => refuseNotThere(failed, { name, repoKey, machineName }),
              // One read job; the record is the `printRepoStatus` step, so a ticket handed back early prints nothing half-done.
              job: { verb: 'repo status', steps: [planStep('printRepoStatus', { name })] },
            },
            {
              starting: t('commands.repo.status.starting', {
                repository: ref,
                machine: machineName,
              }),
              completed: t('commands.repo.status.completed'),
              failed: t('commands.repo.status.failed'),
            }
          );
          if (!result.success || result.state === 'running') return;
          // Managed replica sets are CRUD-from-birth state (R2-F17): surface any set built on this repo alongside its status.
          for (const [setName, set] of await replicaSetsOf(repoKey)) {
            const freshness = set.refreshedAt
              ? `refreshed ${set.refreshedAt}`
              : `created ${set.createdAt}`;
            outputService.info(
              `Replica set "${setName}": ${set.replicas.length} replica(s) on ` +
                `${set.replicas.map((r) => r.node).join(', ')} (${freshness})`
            );
          }
          for (const [setName, set] of await canariesOf(repoKey)) {
            outputService.info(
              `Canary "${setName}": ${set.weight}% -> ${set.image} ` +
                `(stable service ${set.service}, undo snapshot ${set.undoSnapshot})`
            );
          }
        } catch (error) {
          handleError(error);
        }
      }
    );

  // repo list, the whole config's repos, narrowed by where they LIVE. A datastore is the honest unit now (a repo lives in a datastore; the machine is wherever that datastore happens to be attached today), so --datastore joins --machine.
  repo
    .command('list')
    .summary(t('commands.repo.list.descriptionShort'))
    .description(t('commands.repo.list.description'))
    .option('-m, --machine <name>', t('commands.repo.machineOption'))
    .option('--datastore <name>', t('commands.repo.list.datastoreOption'))
    .option('--debug', t('options.debug'))
    .option('--skip-router-restart', t('options.skipRouterRestart'))
    .action(handleRepoList);
  rulesOn(repo, 'list', [oneOf(['machine', 'datastore'])]);
  registerRepoHealthCommand(repo);
  registerRepoRepairCommand(repo);
  registerRepoExactBrowseCommand(repo);
  registerRepoCatCommand(repo);
  registerRepoForkCommand(repo);
  registerRepoDiffCommand(repo);
  registerRepoFlowsCommands(repo);
  registerRepoBranchingCommands(repo);
  // The `repo admin` parent is created ONCE and handed to every registrar that hangs a leaf off it (§5.4's plumbing subtree spans two files).
  const admin = createRepoAdminCommand(repo, program);
  registerRepoMaintenanceCommands(repo, admin);
  registerExtendedRepoCommands(repo, admin);
  // Kept out of repo-admin.ts, which stays config-only (plane-leaf-rule): the orphan verbs reach the machine.
  registerRepoAdminOrphan(admin);
  registerRepoBackupCommands(repo);
  registerRepoMigrateCommand(repo);
  registerRepoReplicateCommands(repo);
  registerRepoCanaryCommands(repo);
  registerRepoSyncCommands(repo);
  registerRepoContainerCommands(repo);
  registerRepoTunnelCommand(repo);
  registerRepoSecretCommands(repo);
  registerRepoGpuCommands(repo);
  registerRepoPermissionCommands(repo);
  registerRepoFreezeCommands(repo);
}
