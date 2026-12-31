import { type Command, Option } from 'commander';
import { t } from '../i18n/index.js';
import { confirmLicenseContact } from '../services/account/license-contact.js';
import { getSubscriptionTokenState } from '../services/account/subscription-auth.js';
import { resolveControlNode } from '../services/config/config-cluster-ops.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import { type ExecuteResult, getExecutor } from '../services/executor/executor-factory.js';
import { pendingExitCode, runCommandJob } from '../services/jobs/command-job.js';
import { bindStepHandler, type PlannedStep, planStep } from '../services/jobs/steps.js';
import { deployRepoKeyIfNeeded } from '../services/repo/repo-key-deployment.js';
import { ensureTargetRepoLicense } from '../services/repo-migrate-license.js';
import { anyOf, rulesOn } from '../utils/command-rules.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { renderLocalExecutionFailure } from '../utils/local-execution-failures.js';
import { assertNoCheckpoint } from '../utils/no-checkpoint.js';
import { type ResolvedRemote, resolveRemoteName } from '../utils/remote-resolve.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { resolveRepoRef } from '../utils/repo-target.js';
import { bwlimitParam } from './bwlimit-param.js';
import { coerceCliParams, validateFunctionParams } from './function-params.js';
import { assertOtherServer } from './other-server.js';
import { settleHandedBack } from './repo-batch-utils.js';
import { applyPullDeltaParams, applyPushDeltaParams } from './repo-delta.js';

interface BackupRunOptions {
  machine?: string;
  /**
   * #74: the datastore mount the repo is RECORDED on, threaded into the transfer
   * itself. renet reads it from the machine vault, so a push whose source repo
   * lives on a named datastore has to declare it or `backup_push` looks for the
   * image under the machine's default and dies on `stat`.
   */
  datastore?: string;
  cluster?: string;
  kubeCluster?: string;
  debug?: boolean;
  skipRouterRestart?: boolean;
}

type RepoConfig = import('@rediacc/shared/config-schema').RepositoryConfig;

/** Resolve extra machines needed for multi-machine operations (e.g., backup push --to-machine). */
/**
 * Execute a renet function in the appropriate mode (local/s3/cloud).
 * Returns whether the execution succeeded so callers can gate follow-up state
 * writes (e.g. recording an auto-delta base only after a successful push),
 * plus the local execution result so callers can parse machine-readable
 * stdout lines (e.g. backup push transfer stats).
 */
async function executeFunction(
  functionName: string,
  params: Record<string, unknown>,
  options: BackupRunOptions,
  job: { verb: string; steps: PlannedStep[] }
): Promise<{ ok: boolean; local?: ExecuteResult }> {
  const machineName = options.machine;

  if (!machineName) {
    throw new ValidationError(t('errors.machineRequiredLocal'));
  }

  const coerced = coerceCliParams(functionName, params as Record<string, string>);
  validateFunctionParams(functionName, coerced);

  outputService.info(
    t('commands.shortcuts.run.executingLocal', { function: functionName, machine: machineName })
  );
  // The follow-up bookkeeping rides the job's ticket as steps (PLAN-detached-jobs J4), so a ticket handed back before the transfer finished records nothing early.
  const outcome = await runCommandJob(
    job.verb,
    {
      functionName,
      machineName,
      kubeCluster: options.kubeCluster,
      datastore: options.datastore,
      params: coerced,
      debug: options.debug,
      skipRouterRestart: options.skipRouterRestart,
    },
    job.steps
  );
  const result = outcome.result;
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
    return { ok: false, local: result };
  }
  if (result.success) {
    outputService.success(
      t('commands.shortcuts.run.completedLocal', { duration: result.durationMs })
    );
    return { ok: true, local: result };
  }
  renderLocalExecutionFailure(
    result,
    t('commands.shortcuts.run.failedLocal', { error: result.error })
  );
  return { ok: false, local: result };
}

/** Apply optional backup push flags (checkpoint, force) to params. */
function applyPushFlags(
  params: Record<string, unknown>,
  options: { checkpoint?: boolean; force?: boolean }
): void {
  if (options.checkpoint) params.checkpoint = true;
  if (options.force) params.override = true;
}

/** Build params for a backup push to a machine. */
export function buildPushParams(
  repo: string,
  repositoryGuid: string,
  resolvedType: 'machine',
  targetName: string,
  options: { checkpoint?: boolean; force?: boolean }
): { params: Record<string, unknown>; dest: string } {
  // The machine target keeps the bare GUID (rsync into the datastore).
  const dest = repositoryGuid;
  const params: Record<string, unknown> = {
    repository: repo,
    dest,
    destinationType: resolvedType,
    to: targetName,
  };
  applyPushFlags(params, options);
  return { params, dest };
}

/** Tell and ask about the license contact when `--provision` is about to create the target; before any spinner. */
export async function confirmContactOfNewTarget(targetName: string): Promise<void> {
  const machines = await configService.listMachines();
  if (!machines.some((m) => m.name === targetName)) await confirmLicenseContact();
}

/**
 * Auto-provision target machine if it doesn't exist and --provider is given.
 */
export async function autoProvisionTarget(
  targetName: string,
  providerName: string,
  sourceMachineName?: string,
  debug?: boolean
): Promise<void> {
  const machines = await configService.listMachines();
  if (machines.some((m) => m.name === targetName)) return;

  let sourceInfra: import('../types/index.js').InfraConfig | undefined;
  if (sourceMachineName) {
    try {
      const sourceMachine = await configService.getLocalMachine(sourceMachineName);
      sourceInfra = sourceMachine.infra;
    } catch {
      /* non-fatal */
    }
  }

  const { createCloudMachine } = await import('../services/tofu/index.js');
  await createCloudMachine(targetName, providerName, {
    inheritInfra: sourceInfra,
    debug: debug ?? false,
  });
}

/**
 * Backup targets ride the data plane (CoW images + rsync/FIEMAP), which is
 * runtime-agnostic, so a cluster target resolves to its control-node machine.
 * The `--up` deploy gating (dual-runtime) lands in wave 5; the transfer itself
 * is unchanged.
 */
async function narrowRemoteToDataPlane(
  resolved: ResolvedRemote
): Promise<{ type: 'machine'; name: string }> {
  if (resolved.type === 'cluster') {
    return { type: 'machine', name: await resolveControlNode(resolved.name) };
  }
  return { type: resolved.type, name: resolved.name };
}

/** Resolve backup target from CLI options. */
async function resolvePushTarget(
  options: Record<string, unknown>
): Promise<{ type: 'machine'; name: string }> {
  if (options.toMachine) {
    return { type: 'machine', name: options.toMachine as string };
  }
  if (options.to) {
    return narrowRemoteToDataPlane(await resolveRemoteName(options.to as string));
  }
  throw new ValidationError(t('commands.repo.push.destRequired'));
}

/** Deploy repo on target machine after a backup push. */
export async function postPushDeploy(
  repo: string,
  targetName: string,
  options: Record<string, unknown>
): Promise<void> {
  const tokenState = getSubscriptionTokenState();
  if (tokenState.kind !== 'ready') {
    outputService.error(t('errors.license.preflightTokenNotReady', { machine: targetName }));
    setExitCode(1);
    return;
  }
  outputService.info(t('commands.repo.push.deploying', { repo, machine: targetName }));
  await deployRepoKeyIfNeeded(repo, targetName);
  // A licence is bound to one machine and the transfer carries none, so a copy landing on a machine that never held this GUID has nothing for `repository_up` to validate (exit 10, `LICENSE_REQUIRED: missing: no license data`). The executor's own retry only counts as a recovery while ANY repo on the machine is licensed, which is why the same flags exited 0 on a machine that held another licensed repo. Issuing for THIS GUID here, as `repo migrate` does, does not depend on that.
  await ensureTargetRepoLicense(repo, targetName);
  const upResult = await getExecutor().execute({
    functionName: 'repository_up',
    machineName: targetName,
    // NO datastore on purpose (#74). The push landed the image wherever the TARGET machine's own vault record points, `resolveExtraMachines` builds `--dest-path` from that record, not from the source's placement, and dispatching here without a declaration resolves to exactly the same place. Passing the source's named mount would name a path that need not exist here.
    params: { repository: repo, mount: true },
    debug: options.debug as boolean | undefined,
  });
  if (settleHandedBack(upResult)) return;
  if (upResult.success) {
    outputService.success(t('commands.repo.push.deployed', { repo, machine: targetName }));
  } else {
    renderLocalExecutionFailure(upResult, t('commands.repo.push.deployFailed', { repo }));
  }
}

/** Attach CoW seed lineage to params if available. */
export function attachSeedLineage(
  params: Record<string, unknown>,
  repoConfig: { parentGuid?: string; grandGuid?: string }
): void {
  const seeds = [repoConfig.parentGuid, repoConfig.grandGuid].filter((g): g is string => !!g);
  const uniqueSeeds = [...new Set(seeds)];
  if (uniqueSeeds.length > 0) {
    params.seed = uniqueSeeds.join(',');
  }
}

/** Build push params (provision, key deploy, seed lineage, bwlimit, delta wiring). */
async function preparePush(
  repo: string,
  options: Record<string, unknown>,
  repoConfig: RepoConfig,
  resolvedType: 'machine',
  targetName: string
): Promise<{ params: Record<string, unknown>; dest: string; retainBase?: string }> {
  if (options.provision) {
    await confirmContactOfNewTarget(targetName);
    await autoProvisionTarget(
      targetName,
      options.provision as string,
      options.machine as string,
      options.debug as boolean
    );
  }
  if (resolvedType === 'machine') {
    await deployRepoKeyIfNeeded(repo, targetName);
  }

  const { params, dest } = buildPushParams(
    repo,
    repoConfig.repositoryGuid,
    resolvedType,
    targetName,
    options
  );
  attachSeedLineage(params, repoConfig);
  if (options.bwlimit !== undefined) params.bwlimit = bwlimitParam(String(options.bwlimit));

  // Deterministic CoW-delta push (machine target only). Resolves a base (explicit or hands-free) and retains a fresh immutable base on both ends; returns the GUID to record on success.
  const retainBase =
    resolvedType === 'machine'
      ? await applyPushDeltaParams(params, options, repoConfig, targetName)
      : undefined;
  return { params, dest, retainBase };
}

/**
 * Push a repo backup addressed by its positional `<ref>`.
 *
 * The ref derives the SOURCE (the machine, or cluster control node, the repo
 * currently lives on); `--to` still names the DESTINATION place.
 * The pushed copy is a backup artifact, so there is no post-push deploy here:
 * `backup restore --up` is the verb that boots one.
 */
async function pushRepo(ref: string, options: Record<string, unknown>): Promise<void> {
  assertNoCheckpoint(options.checkpoint);
  const { name, repoKey, machineName, kubeCluster } = await resolveRepoRef(ref);
  const repoConfig = await configService.getRepository(repoKey);
  if (!repoConfig) {
    throw new ValidationError(t('errors.repositoryNotFound', { name }));
  }

  const execOptions: Record<string, unknown> = {
    ...options,
    machine: machineName,
    ...(kubeCluster !== undefined && { kubeCluster }),
    // The SOURCE side's datastore: the push reads the image from where this repo actually lives. The destination's is a separate question, answered by the target machine's own vault record (see postPushDeploy).
    datastore: await recordedDatastoreMount(repoKey),
  };

  const { type: resolvedType, name: targetName } = await resolvePushTarget(execOptions);
  await assertOtherServer(name, machineName, targetName);
  const { params, retainBase } = await preparePush(
    repoKey,
    execOptions,
    repoConfig,
    resolvedType,
    targetName
  );

  // Show the human-readable target name; the dest GUID/path is renet detail.
  outputService.info(t('commands.repo.push.pushing', { repo: ref, dest: targetName }));
  await executeFunction('backup_push', params, execOptions, {
    verb: 'repo push',
    steps: [
      planStep('reportPushStats', {
        repo: name,
        target: targetName,
        targetType: resolvedType,
        format: getOutputFormat(),
        entry: repoKey,
      }),
      // retainBase is set only for machine targets; the commit-meta successor syncs an immutable commit's mirror to the target.
      ...(resolvedType === 'machine'
        ? [
            planStep('renewOutdatedLicence', {
              guid: repoConfig.repositoryGuid,
              target: targetName,
            }),
            ...pushFinalizeSteps(repoKey, repoConfig, targetName, params, retainBase),
          ]
        : []),
    ],
  });
}

/**
 * The steps a successful machine push owes (PLAN-detached-jobs J4, J16): record the
 * retained delta base and, when the pushed object is an immutable commit, the
 * `repository_commit_meta` successor that reconstructs its state mirror on the target
 * so cross-machine `rdc repo log` works post-push (commit metadata travels in the
 * image but the out-of-volume mirror does not). Both are best-effort: the push
 * already succeeded, so a failure in either is non-fatal.
 */
function pushFinalizeSteps(
  repo: string,
  repoConfig: RepoConfig,
  machine: string,
  params: Record<string, unknown>,
  retainBase: string | undefined
): PlannedStep[] {
  const steps: PlannedStep[] = [];
  if (retainBase) {
    steps.push(
      planStep('recordPushBase', {
        repo,
        machine,
        method: params.deltaBase ? 'delta' : 'rsync',
        verifiedBase: retainBase,
      })
    );
  }
  if (repoConfig.immutable) steps.push(commitMetaStep(repoConfig, machine));
  return steps;
}

/** The `repository_commit_meta` successor of an immutable push: the commit's metadata, carried as plain step params. */
function commitMetaStep(repoConfig: RepoConfig, target: string): PlannedStep {
  const meta: Record<string, string | undefined> = {
    message: repoConfig.commitMessage,
    author: repoConfig.commitAuthor,
    parent: repoConfig.commitParent,
    grand: repoConfig.grandGuid,
  };
  const present = Object.fromEntries(Object.entries(meta).filter(([, value]) => !!value));
  return planStep('syncCommitMeta', { target, commit: repoConfig.repositoryGuid, ...present });
}

/** Resolve backup source from CLI options. */
async function resolvePullSource(
  options: Record<string, unknown>
): Promise<{ type: 'machine'; name: string }> {
  if (options.fromMachine) {
    return { type: 'machine', name: options.fromMachine as string };
  }
  if (options.from) {
    return narrowRemoteToDataPlane(await resolveRemoteName(options.from as string));
  }
  throw new ValidationError(t('commands.repo.pull.sourceRequired'));
}

/** Deploy repo on target machine after a backup pull. */
export async function postPullDeploy(
  repo: string,
  targetMachine: string,
  options: Record<string, unknown>
): Promise<void> {
  const tokenState = getSubscriptionTokenState();
  if (tokenState.kind !== 'ready') {
    outputService.error(t('errors.license.preflightTokenNotReady', { machine: targetMachine }));
    setExitCode(1);
    return;
  }
  outputService.info(t('commands.repo.pull.deploying', { repo, machine: targetMachine }));
  await deployRepoKeyIfNeeded(repo, targetMachine);
  const upResult = await getExecutor().execute({
    functionName: 'repository_up',
    machineName: targetMachine,
    // The pull landed on the repo's own home, so this is the same mount the pull itself declared (#74).
    datastore: options.datastore as string | undefined,
    params: { repository: repo, mount: true },
    debug: options.debug as boolean | undefined,
  });
  if (settleHandedBack(upResult)) return;
  if (upResult.success) {
    outputService.success(t('commands.repo.pull.deployed', { repo, machine: targetMachine }));
  } else {
    renderLocalExecutionFailure(upResult, t('commands.repo.pull.deployFailed', { repo }));
  }
}

/**
 * Pull a repo backup addressed by its positional `<ref>`.
 *
 * The ref derives the repo's home machine, which is where the pull lands (and,
 * with `--up`, deploys); `--from` names the source place.
 */
async function pullRepo(ref: string, options: Record<string, unknown>): Promise<void> {
  const { repoKey, machineName, kubeCluster } = await resolveRepoRef(ref);
  const params: Record<string, unknown> = { repository: repoKey };

  const execOptions: Record<string, unknown> = {
    ...options,
    machine: machineName,
    ...(kubeCluster !== undefined && { kubeCluster }),
    // A pull lands on the repo's OWN home, so the recorded mount is both where renet writes the image and where a following `--up` must look for it.
    datastore: await recordedDatastoreMount(repoKey),
  };

  const { type: resolvedType, name: sourceName } = await resolvePullSource(execOptions);

  params.sourceType = resolvedType;
  params.from = sourceName;
  if (execOptions.force) params.force = true;
  if (execOptions.bwlimit !== undefined) params.bwlimit = bwlimitParam(String(execOptions.bwlimit));
  // Delta pull is machine-source only.
  if (resolvedType === 'machine') applyPullDeltaParams(params, execOptions);

  const repoConfig = await configService.getRepository(repoKey);
  if (repoConfig) {
    attachSeedLineage(params, repoConfig);
  }

  await deployRepoKeyIfNeeded(repoKey, machineName);

  outputService.info(t('commands.repo.pull.pulling', { repo: ref }));
  // `--up` is the successor: the deploy runs as its own job once the pull job succeeded, from whichever observer sees it finish first.
  const datastore = execOptions.datastore as string | undefined;
  await executeFunction('backup_pull', params, execOptions, {
    verb: 'repo pull',
    steps: [
      // Before anything here can start what arrived.
      planStep('renewOutdatedLicence', { guid: repoConfig?.repositoryGuid }),
      planStep('reportTransfer', {
        repo: ref,
        format: getOutputFormat(),
        // Without `--up` what arrived waits for a start by its name even where the app started by itself before.
        ...(!execOptions.up && {
          isLeftStopped: true,
          entry: repoKey,
          ...(datastore !== undefined && { datastore }),
        }),
      }),
      ...(execOptions.up
        ? [
            planStep('pullDeploy', {
              repo: repoKey,
              ...(datastore === undefined ? {} : { datastore }),
              debug: execOptions.debug === true,
            }),
          ]
        : []),
    ],
  });
}

bindStepHandler('pullDeploy', async ({ machine, params }) => {
  await postPullDeploy(String(params.repo), machine, {
    datastore: typeof params.datastore === 'string' ? params.datastore : undefined,
    debug: params.debug === true,
  });
});

/**
 * Register backup-related commands directly on the repo command:
 * - repo push <ref>
 * - repo pull <ref>
 */
export function registerRepoBackupCommands(repoCommand: Command): void {
  // repo push <ref> --to <place>
  repoCommand
    .command('push')
    .summary(t('commands.repo.push.descriptionShort'))
    .description(t('commands.repo.push.description'))
    .argument('<ref>', t('options.repoRef'))
    .option('--to <remote>', t('commands.repo.push.optionTo'))
    .addOption(new Option('--to-machine <machine>').hideHelp())
    .option('--provision <provider>', t('commands.repo.push.optionProvision'))
    .option('--checkpoint', t('commands.repo.push.optionCheckpoint'))
    .option('--force', t('commands.repo.push.optionForce'))
    .option('--bwlimit <limit>', t('commands.repo.push.optionBwlimit'))
    .option('--delta-base <guid>', t('commands.repo.push.optionDeltaBase'))
    .addOption(
      new Option('--strategy <strategy>', t('commands.repo.push.optionStrategy')).choices([
        'auto',
        'physical',
        'shared',
      ])
    )
    .option('--debug', t('options.debug'))
    .option('--skip-router-restart', t('options.skipRouterRestart'))
    .action(async (ref: string, options: Record<string, unknown>) => {
      try {
        await pushRepo(ref, options);
      } catch (error) {
        handleError(error);
      }
    });
  rulesOn(repoCommand, 'push', [anyOf(['to', 'to-machine'])]);

  // repo pull <ref> --from <place>
  repoCommand
    .command('pull')
    .summary(t('commands.repo.pull.descriptionShort'))
    .description(t('commands.repo.pull.description'))
    .argument('<ref>', t('options.repoRef'))
    .option('--from <remote>', t('commands.repo.pull.optionFrom'))
    .addOption(new Option('--from-machine <machine>').hideHelp())
    .option('--force', t('commands.repo.pull.optionForce'))
    .option('--up', t('commands.repo.pull.optionUp'))
    .option('--bwlimit <limit>', t('commands.repo.pull.optionBwlimit'))
    .option('--delta-base <guid>', t('commands.repo.pull.optionDeltaBase'))
    .addOption(
      new Option('--strategy <strategy>', t('commands.repo.pull.optionStrategy')).choices([
        'auto',
        'physical',
        'shared',
      ])
    )
    .option('--debug', t('options.debug'))
    .option('--skip-router-restart', t('options.skipRouterRestart'))
    .action(async (ref: string, options: Record<string, unknown>) => {
      try {
        await pullRepo(ref, options);
      } catch (error) {
        handleError(error);
      }
    });
  rulesOn(repoCommand, 'pull', [anyOf(['from', 'from-machine'])]);
}
