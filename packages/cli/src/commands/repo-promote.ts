import { randomUUID } from 'node:crypto';
import type { Command } from 'commander';
import { findUnreachable, RemoteWriteFailedClosedError } from '../adapters/remote-config-errors.js';
import { t } from '../i18n/index.js';
import { reconcileBackupSchedules } from '../services/backup/repo-change-hook.js';
import { configService } from '../services/config/config-resources.js';
import { choosePrePromoteKey, keepReplacedData } from '../services/config/pre-promote-entry.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import { commandJobTickets, runCommandJob } from '../services/jobs/command-job.js';
import { outstandingSteps } from '../services/jobs/run-job.js';
import { bindStepHandler, planStep } from '../services/jobs/steps.js';
import { stepNameOf } from '../services/jobs/steps-support.js';
import { keyRef, promoteCommand } from '../services/repo/exact-ref.js';
import { notWhereExpected } from '../services/repo/not-where-expected.js';
import { listRepoGuids } from '../services/repo/repo-mount-check.js';
import { ERROR_CODES } from '../types/errors.js';
import type { RepositoryConfig } from '../types/index.js';
import { CliExitError, stateMismatch } from '../utils/cli-exit-error.js';
import { CMD, enforceResolvedTarget } from '../utils/command-policy.js';
import { handleError, ValidationError } from '../utils/errors.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { resolveRepoRef } from '../utils/repo-target.js';
import { expectedOf, isSameDataByOtherName } from './repo-expected.js';
import { settleRepoJob } from './repo-job-outcome.js';
import { finishPromote, type UnfinishedPromote, unfinishedPromote } from './repo-promote-again.js';
import { isSettled, readPromoteAnswer, SETTLE, whyDown } from './repo-promote-start.js';

/**
 * `repo promote <fork-ref>` (spec/03 §5.4, renamed from `repo takeover`): make a
 * validated fork the production repository under its parent's name. The grand keeps
 * its identity (GUID, networkId, domains, autostart, backup chain) and receives the
 * fork's data; the old production data is preserved as a backup fork.
 *
 * Boundary (R2-F16): promote never fetches bytes. Use `repo push` / `backup restore`
 * to bring data in from another place first.
 */
interface PromoteOptions {
  yes?: boolean;
  debug?: boolean;
  skipRouterRestart?: boolean;
}

/**
 * Typed failure for a config save that fails after the machine promote.
 * ORDER: machine first, config second. Promote swaps two images that both still exist, so a second swap would undo it.
 * The machine tells a repeat from a way back by the name of the operation ({@link operationOf}), so the same command
 * again saves the config and swaps nothing. A ticket of an older rdc has no such name: the error forbids the re-run then
 * and names the manual fix.
 */
function configSaveFailure(
  error: unknown,
  params: Record<string, string>,
  repeatable: boolean
): CliExitError {
  const networkDown = error instanceof RemoteWriteFailedClosedError || !!findUnreachable(error);
  const vars = { ...params, reason: error instanceof Error ? error.message : String(error) };
  return new CliExitError(
    networkDown ? ERROR_CODES.NETWORK_ERROR : ERROR_CODES.GENERAL_ERROR,
    repeatable
      ? t('commands.repo.promote.configSaveFailedRepeat', vars)
      : t('commands.repo.promote.configSaveFailed', vars),
    { retryable: repeatable }
  );
}

/**
 * What this one promote is called on the machine. A promote whose answer was lost, or whose config was not saved, has left
 * a ticket with its step undone, and the same command again is that promote: it sends the same name, and the machine
 * answers without another swap. The name of the fork has to be the same as well, since a way back promotes the same GUID
 * under the name of the backup entry, and that is a new one.
 */
function operationOf(fork: string, forkGuid: string): string {
  const undone = commandJobTickets()
    .map((ticket) => ticket.steps.find((step) => stepNameOf(step.name) === SETTLE)?.params)
    .filter((params) => params?.fork === fork && params.forkGuid === forkGuid && params.operation)
    // A first try that failed keeps its step undone for good, though a later ticket has finished that promote.
    .find((params) => !isSettled(params?.operation));
  return undone ? String(undone.operation) : randomUUID();
}

/** What the machine says besides that it is done: that the app is down, and that it will not come back by itself. */
function sayAnswer(output: string | undefined, name: string, fork: string): void {
  const answer = readPromoteAnswer(output);
  for (const line of [whyDown(answer, name, fork), answer.autostart_lost])
    if (line) outputService.warn(line);
}

/**
 * Tell the machine that this config knows what the GUID of the fork holds now. Until then it refuses to delete, replace
 * or start that data, so this comes only after the config is saved. It can be told twice.
 */
async function confirmPromote(
  params: Readonly<Record<string, unknown>>,
  keptAs: string
): Promise<void> {
  const result = await getExecutor().execute({
    functionName: 'repository_promote',
    machineName: String(params.machine),
    datastore: typeof params.datastore === 'string' ? params.datastore : undefined,
    params: {
      parent: params.grandGuid,
      fork: params.forkGuid,
      operation: params.operation,
      confirm: 'now',
      // A client whose config is older calls it by the name of the fork, and is refused by this one.
      kept_as: keptAs,
    },
    captureOutput: true,
    quietSpinners: true,
    probe: true,
    skipRouterRestart: true,
  });
  if (result.success) return;
  // The step stays undone, so the next observer of the job tells the machine again.
  throw new Error(
    t('commands.repo.promote.notConfirmed', {
      machine: String(params.machine),
      fork: String(params.fork),
      error: result.error ?? '-',
    })
  );
}

/**
 * The GUID of the promoted fork. A ticket from before this version has none. Its first run can have moved the record
 * already, and the fork's name can be that of a new fork since, so with two repositories there nobody can tell. One
 * repository under both is no such case: that is a way back on the same day, or a first run that was stopped half-way.
 */
async function promotedGuid(param: unknown, fork: string, backup: string): Promise<string> {
  if (typeof param === 'string' && param !== '') return param;
  const kept = await configService.getRepository(backup);
  const named = await configService.getRepository(fork);
  if (kept && named && kept.repositoryGuid !== named.repositoryGuid) {
    throw new Error(
      `"${fork}" and "${backup}" are both in the config, and this job is of an older rdc, which did not record which of them was promoted. Nothing was changed. If "${fork}" is a new fork, all is in order. If it is the one that was promoted, it holds the old production data now: do not promote it again`
    );
  }
  const record = kept ?? named;
  if (!record) throw new Error(`Repository "${fork}" is not in the config`);
  return record.repositoryGuid;
}

/**
 * The `settlePromote` step: the machine swapped the two images, so the config follows. The fork's record moves to the
 * pre-promote backup entry and the backup units re-render (pre-promote-entry.ts). A rerun after the move finds the record
 * by its GUID, and only re-renders the units.
 */
bindStepHandler('settlePromote', async ({ params, output }) => {
  for (const key of ['fork', 'grand', 'machine', 'backup'] as const) {
    if (typeof params[key] !== 'string' || params[key] === '') {
      throw new Error(`step param "${key}" is missing`);
    }
  }
  const forkRef = String(params.fork);
  const machineName = String(params.machine);
  const backupName = String(params.backup);
  const guid = await promotedGuid(params.forkGuid, forkRef, backupName);
  let kept: string;
  try {
    kept = await keepReplacedData(forkRef, guid, backupName);
  } catch (error) {
    const names = { fork: forkRef, grand: String(params.grand), machine: machineName };
    throw configSaveFailure(error, { ...names, backup: backupName }, !!params.operation);
  }
  outputService.success(t('commands.repo.promote.completed'));
  outputService.info(t('commands.repo.promote.backupInfo', { backup: kept }));
  outputService.info(
    t('commands.repo.promote.revertHint', { command: promoteCommand(keyRef(kept)) })
  );
  sayAnswer(output, String(params.grand), forkRef);
  // G4: the fork ref was renamed to the pre-promote backup, so the backup units re-render.
  await reconcileBackupSchedules(machineName);
  if (params.operation) await confirmPromote(params, kept);
});

/** A promote swaps two disks of one datastore. Refuse with that reason while the machine says that it does not have both. */
async function assertTogether(
  machine: string,
  ...[fork, grand]: { name: string; config: RepositoryConfig }[]
): Promise<void> {
  const datastore = await recordedDatastoreMount(grand.name);
  const here = await listRepoGuids(machine, { datastore }).catch(() => undefined);
  // A machine that cannot say it is not asked again here: the job itself refuses then.
  const missing = [fork, grand].filter(
    ({ config }) => here && !here.has(config.repositoryGuid.toLowerCase())
  );
  if (missing.length === 0) return;
  const { config } = missing[0];
  const known = await notWhereExpected({ guid: config.repositoryGuid, machine, datastore });
  if (known) throw known;
  const about = { fork: fork.name, grand: grand.name, machine };
  const names = missing.map((one) => one.name).join(', ');
  throw stateMismatch(t('commands.repo.promote.notTogether', { ...about, missing: names }));
}

/** The machine has swapped already, so nothing is asked and nothing is swapped: it is told, and production starts. */
async function finishAgain(unfinished: UnfinishedPromote): Promise<void> {
  await enforceResolvedTarget(CMD.REPO_PROMOTE, { ref: unfinished.grand });
  const steps = await finishPromote(unfinished);
  const left = outstandingSteps(steps);
  if (left.length === 0 && [...steps.ran, ...steps.doneElsewhere].includes(SETTLE)) return;
  outputService.warn(
    t('commands.job.stepsUnfinished', {
      verb: 'repo promote',
      steps: left.length > 0 ? left.join(', ') : SETTLE,
    })
  );
  setExitCode(Math.max(1, steps.exitCode ?? 1));
}

async function handleRepoPromote(ref: string, options: PromoteOptions): Promise<void> {
  try {
    const unfinished = await unfinishedPromote(ref);
    if (unfinished) return await finishAgain(unfinished);
    const { machineName, repoKey, kubeCluster } = await resolveRepoRef(ref);

    // Promote swaps two LUKS images inside one docker datastore; there is no
    // kubernetes equivalent in v1, so refuse a cluster-placed repo early rather than failing downstream with a confusing renet error.
    if (kubeCluster) {
      throw new ValidationError(t('errors.cluster.dockerOnlyVerb', { verb: 'promote' }));
    }

    // Destructive verb: resolve the STRICT key so a bare ambiguous ref fails closed (#495) instead of promoting (or refusing) the wrong record.
    const { key: forkRef, config: forkConfig } =
      // Only a fork can be promoted, so only a fork is named.
      await configService.resolveDestructiveTarget(repoKey, ({ key, kind }) =>
        kind === 'fork' ? promoteCommand(keyRef(key)) : undefined
      );

    if (!forkConfig.parentGuid) {
      throw new ValidationError(t('commands.repo.promote.notAFork', { name: forkRef }));
    }

    const grandGuid = forkConfig.grandGuid ?? forkConfig.parentGuid;
    const repos = await configService.listRepositories();
    const grandEntry = repos.find((r) => r.config.repositoryGuid === grandGuid);
    if (!grandEntry) {
      throw new ValidationError(t('commands.repo.promote.grandNotFound', { name: forkRef }));
    }

    await enforceResolvedTarget(CMD.REPO_PROMOTE, { ref: grandEntry.name });
    await assertTogether(machineName, { name: forkRef, config: forkConfig }, grandEntry);

    if (!options.yes) {
      const { askConfirm } = await import('../utils/prompt.js');
      const confirmed = await askConfirm(
        t('commands.repo.promote.confirm', { grand: grandEntry.name, fork: forkRef })
      );
      if (!confirmed) {
        outputService.info(t('status.cancelled'));
        return;
      }
    }

    outputService.info(
      t('commands.repo.promote.starting', {
        grand: grandEntry.name,
        fork: forkRef,
        machine: machineName,
      })
    );

    const backupName = await choosePrePromoteKey(forkRef);
    const operation = operationOf(forkRef, forkConfig.repositoryGuid);
    const datastore = await recordedDatastoreMount(grandEntry.name);
    // One job; renaming the fork to the backup entry and re-rendering the schedules is its success step, so a ticket handed back early records no swap that has not happened.
    const promote = (confirmed: boolean) =>
      runCommandJob(
        'repo promote',
        {
          functionName: 'repository_promote',
          machineName,
          // #74: both images are the same FAMILY, so one recorded placement answers
          // for the grand and the fork alike, a fork lives beside its parent.
          datastore,
          params: {
            parent: grandEntry.config.repositoryGuid,
            fork: forkConfig.repositoryGuid,
            operation,
            // It is known here only once the config is saved: confirmPromote says so then.
            confirm: 'later',
            expect: expectedOf(forkRef, { ...forkConfig, grandGuid }, confirmed),
          },
          captureOutput: true,
          debug: options.debug,
          skipRouterRestart: options.skipRouterRestart,
        },
        [
          planStep('settlePromote', {
            fork: forkRef,
            forkGuid: forkConfig.repositoryGuid,
            grand: grandEntry.name,
            grandGuid: grandEntry.config.repositoryGuid,
            operation,
            ...(datastore === undefined ? {} : { datastore }),
            machine: machineName,
            backup: backupName,
          }),
          planStep('renewOutdatedLicence', {}),
          planStep('promoteStart', {
            repo: grandEntry.name,
            fork: forkRef,
            forkGuid: forkConfig.repositoryGuid,
            operation,
            ...(datastore === undefined ? {} : { datastore }),
            debug: options.debug === true,
            skipRouterRestart: options.skipRouterRestart === true,
          }),
        ]
      );
    let outcome = await promote(false);
    const nameOf = (guid: string) => repos.find((r) => r.config.repositoryGuid === guid)?.name;
    if (await isSameDataByOtherName(outcome.result, forkRef, nameOf)) outcome = await promote(true);
    settleRepoJob('repo promote', outcome, t('commands.repo.promote.failed'));
  } catch (error) {
    handleError(error);
  }
}

export function registerRepoPromoteCommand(repo: Command): void {
  repo
    .command('promote')
    .summary(t('commands.repo.promote.descriptionShort'))
    .description(t('commands.repo.promote.description'))
    .argument('<fork-ref>', t('options.repoRef'))
    .option('-y, --yes', t('options.yes'))
    .option('--debug', t('options.debug'))
    .option('--skip-router-restart', t('options.skipRouterRestart'))
    .action(async (ref: string, options: PromoteOptions) => {
      await handleRepoPromote(ref, options);
    });
}
