/**
 * The delete side of `rdc repo`: the delete action body, its post-delete settlement and the local
 * VS Code SSH cleanup. The verbs are registered in repo-create-delete.ts.
 */

import type { AsideFields } from '@rediacc/shared/config-slices';
import { formatElapsed } from '@rediacc/shared/formatters/elapsed';
import { findUnreachable, RemoteWriteFailedClosedError } from '../adapters/remote-config-errors.js';
import { t } from '../i18n/index.js';
import {
  generateConnectionName,
  removePersistedKeys,
  removeSSHConfigEntry,
} from '../remote/vscode/index.js';
import { parseRef } from '../services/addressing/ref-parser.js';
import { reconcileBackupSchedules } from '../services/backup/repo-change-hook.js';
import { configService } from '../services/config/config-resources.js';
import { ensureRepositoryNetworkId } from '../services/config/network-id-discovery.js';
import { outputService } from '../services/core/output.js';
import { writeProgress } from '../services/core/progress-output.js';
import { currentRequestConfig } from '../services/core/request-context.js';
import { runCommandJob } from '../services/jobs/command-job.js';
import { planStep } from '../services/jobs/steps.js';
import type { DeleteKeepAnswer } from '../services/repo/deleted-contract.js';
import {
  earliestEnd,
  entryOf,
  keptAnswerOf,
  listDeleted,
  readKeepAnswer,
  readNowAnswer,
  saysWeekUnknown,
  weekUnknown,
} from '../services/repo/deleted-week.js';
import { deleteCommand, exactRef, keyRef } from '../services/repo/exact-ref.js';
import { clearPushBases } from '../services/repo/push-bases.js';
import { endTemporaryFork } from '../services/repo/temporary-forks.js';
import { ERROR_CODES } from '../types/errors.js';
import { logForAi } from '../utils/ai-asking.js';
import { CliExitError, stateMismatch } from '../utils/cli-exit-error.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { resolveRepoRef } from '../utils/repo-target.js';
import { utcTime } from '../utils/utc-time.js';
import { guestsOf, warnOfGuests } from './backup-purge-others.js';
import { expectFor, type Meant, saysTheyAreMeant, withCode } from './repo-delete-expected.js';
import { assertPurgeHitsNoOther, otherPlaces, settleBackupsOf } from './repo-delete-places.js';
import {
  type DeletedRepoConfig,
  isFork,
  settleConfigEntry,
  settleRepoLicense,
} from './repo-delete-settle.js';
import { endWherePurgeIsLeft } from './repo-delete-unattended.js';
import {
  answerFor,
  assertPersonDeletesNow,
  bringBackNext,
  COPY_AT_ONCE,
  copyDeleteCall,
  type DeleteCall,
  eraseKeyNext,
  isCopyAfterAll,
  kindOf,
  noEndOfWeek,
  originalDeleteCall,
  purgeNeedsNow,
  renderDeleteRefusal,
  sayEraseKey,
  sayKeptAside,
} from './repo-delete-week.js';
import { printRepoResult, settleRepoJob } from './repo-job-outcome.js';

/** Clean up local VS Code SSH artifacts after a repo delete. Non-fatal. */
async function cleanupDeletedRepoSSH(machineName: string, repoName: string): Promise<void> {
  const teamName = (await configService.applyDefaults({})).team ?? '';
  const connectionName = generateConnectionName(teamName, machineName, repoName);
  removeSSHConfigEntry(connectionName);
  removePersistedKeys(teamName, machineName, repoName);
}

/** The same for every name the repository was addressed by: `repo delete app` resolves to `app:latest`, and artifacts kept under the bare name would survive. */
async function cleanupSSH(machineName: string, name: string, originalRef?: string): Promise<void> {
  for (const ref of new Set([name, originalRef ?? name])) {
    await cleanupDeletedRepoSSH(machineName, ref).catch(() => {});
  }
}

/** Log total step duration and mark timeline as rendered. */
export function renderTimelineTotal(steps: { duration_ms: number }[]): void {
  const totalMs = steps.reduce((sum, s) => sum + s.duration_ms, 0);
  writeProgress(`\nTotal: ${formatElapsed(totalMs)}\n`);
  outputService.setTimelineRendered();
}

/** Handle post-delete success: cleanup, timeline, config-entry settlement, hints. */
export async function handleDeleteSuccess(
  name: string,
  machineName: string,
  repoConfig: DeletedRepoConfig,
  archiveConfig: boolean,
  result: import('../services/executor/local-executor.js').ExecuteResult,
  originalRef?: string,
  purgeBackups = false,
  now = false
): Promise<void> {
  await cleanupSSH(machineName, name, originalRef);

  if (result.allSteps && result.allSteps.length > 0) {
    renderTimelineTotal(result.allSteps);
  } else {
    outputService.success(t('commands.repo.delete.completed'));
  }
  await clearPushBases({ name, guid: repoConfig.repositoryGuid });
  // ORDER: machine first, config second, and the pair is made safe by retry instead of by swapping. Config-first would risk the worse half-state: a config with no entry for an image that still exists on the machine (an orphaned encrypted volume nothing can name or reach). Machine-first leaves at worst an entry whose image is gone, and the retry converges: the presence probe in resolveRepoRef reports the image absent, the machine dispatch is skipped, and this settle step runs again.
  // The steps after this save (backup schedule reconcile, cloud backup settle, license settle) are deliberately DEFERRED to the retry rather than run before the throw: all three read the config entry this save settles (retention, archive and license state hang off it), so running them against an unsettled entry would act on stale state. The retry converges to this same function with the image absent, and runs them then.
  try {
    await settleConfigEntry(name, machineName, repoConfig, archiveConfig);
  } catch (error) {
    const flags = [
      archiveConfig && '--archive-config',
      purgeBackups && '--purge-backups',
      now && '--now',
      '-y',
    ]
      .filter(Boolean)
      .join(' ');
    const networkDown = error instanceof RemoteWriteFailedClosedError || !!findUnreachable(error);
    throw new CliExitError(
      networkDown ? ERROR_CODES.NETWORK_ERROR : ERROR_CODES.GENERAL_ERROR,
      t('commands.repo.delete.configSaveFailed', {
        repository: name,
        machine: machineName,
        reason: error instanceof Error ? error.message : String(error),
        command: deleteCommand(keyRef(name), undefined, flags),
      }),
      { retryable: true }
    );
  }
  await reconcileBackupSchedules(machineName);
  await settleBackupsOf({
    repository: name,
    record: repoConfig,
    machine: machineName,
    purgeBackups,
    isInUse: true,
  });
  await settleRepoLicense(name, repoConfig);
  if (now) sayEraseKey(name, repoConfig.repositoryGuid, archiveConfig);
}

/** What the settlement of a delete knows: the ticket carries it, so another process can settle it later. */
interface DeleteSettlement {
  name: string;
  machineName: string;
  repoConfig: DeletedRepoConfig;
  archiveConfig: boolean;
  originalRef?: string;
  purgeBackups: boolean;
  /** The call was to keep the repository for a week. */
  keeps: boolean;
  now: boolean;
  /** What the machine answered. */
  output?: string;
}

/**
 * Settle a delete by what the machine answered. An end of the week in it means that the repository lies aside, whatever
 * was asked. A call that should have kept it and names no end settles nothing, neither record nor licence nor backups.
 */
export async function settleDelete(s: DeleteSettlement): Promise<void> {
  const { name, machineName, repoConfig } = s;
  const guid = repoConfig.repositoryGuid;
  const kept = readKeepAnswer(s.output, guid);
  if (kept) return await settleKeptAside(s, kept);
  if (s.keeps) throw await noEndOfWeek(name, machineName, guid);
  // A success alone says nothing: without --now the machine decides what is an original, and keeps it.
  if (s.output === undefined && !s.now) {
    const aside = await askWhetherKept(s);
    if (aside) return await settleKeptAside(s, aside);
  }
  await handleDeleteSuccess(
    name,
    machineName,
    repoConfig,
    s.archiveConfig,
    { success: true, stdout: '', stderr: '', exitCode: 0, durationMs: 0 },
    s.originalRef,
    s.purgeBackups,
    s.now
  );
}

/** Nobody has the answer of the delete any more, so the machine is asked whether it keeps the disk. */
async function askWhetherKept({
  name,
  machineName,
  repoConfig,
}: DeleteSettlement): Promise<DeleteKeepAnswer | undefined> {
  const guid = repoConfig.repositoryGuid;
  const datastore = await recordedDatastoreMount(name);
  const list = await listDeleted(machineName, { repository: guid, datastore, olderHasNone: true });
  // An older disk can lie aside beside the app in use. The delete has not taken place then, and nothing is settled.
  if (list.lives === true) throw await noEndOfWeek(name, machineName, guid, datastore);
  const entry = entryOf(list, guid);
  if (!entry) {
    // An older renet keeps nothing. Any other has to say that it is gone.
    const isGone = list.older === true || (list.error === null && list.lives === false);
    if (!isGone) throw await noEndOfWeek(name, machineName, guid, datastore);
    return undefined;
  }
  return keptAnswerOf(entry);
}

/**
 * The repository lies aside: its licence is retired, and the mark of its cloud backups waits until the disk is gone. The
 * machine's part is done, so a mark that cannot be set is named and changes nothing else.
 */
async function settleKeptAside(s: DeleteSettlement, answer: DeleteKeepAnswer): Promise<void> {
  const { name, machineName, repoConfig } = s;
  await cleanupSSH(machineName, name, s.originalRef);
  sayKeptAside(name, machineName, answer);
  await settleBackupsOf({
    repository: name,
    record: repoConfig,
    machine: machineName,
    purgeBackups: false,
    until: utcTime(earliestEnd(answer)),
    isInUse: true,
  });
  await settleRepoLicense(name, repoConfig);
  // The next push after an undelete sends the whole image, so the week needs no base copy.
  await clearPushBases({ name, guid: repoConfig.repositoryGuid });
  // Last, since a repeated delete does all of this again until the entry is in the archive.
  await keepRecord(name, machineName, {
    asideUntil: utcTime(earliestEnd(answer)),
    asideOn: machineName,
    asideIn: answer.datastore,
  });
  await reconcileBackupSchedules(machineName);
}

/**
 * Move the config entry to the archive, which keeps the only key of the disk. A served run without a store to save to
 * leaves the entry where it is: the disk can be found by its GUID all the same.
 */
async function keepRecord(name: string, machine: string, aside: AsideFields): Promise<void> {
  const served = currentRequestConfig();
  if (served && served.writeback === undefined) {
    outputService.info(t('commands.repo.delete.keptRecordStays', { repository: name }));
    return;
  }
  try {
    await configService.archiveRepository(name, aside);
  } catch (error) {
    const networkDown = error instanceof RemoteWriteFailedClosedError || !!findUnreachable(error);
    throw new CliExitError(
      networkDown ? ERROR_CODES.NETWORK_ERROR : ERROR_CODES.GENERAL_ERROR,
      t('commands.repo.delete.keptSaveFailed', {
        repository: name,
        machine,
        reason: error instanceof Error ? error.message : String(error),
        command: deleteCommand(await exactRef(name), undefined, '-y'),
      }),
      { retryable: true }
    );
  }
  outputService.info(t('commands.repo.delete.keptRecord'));
}

/**
 * A repository of a cluster lies where renet's delete does not look. An older renet found nothing there and said that all was
 * done, and this command then settled its record, its licence and its backups, while the app ran on. So it is refused here
 * too, whatever renet the machine has.
 */
function kubeDeleteRefusal(repository: string, cluster: string): CliExitError {
  return stateMismatch(t('commands.repo.delete.kubeNotSupported', { repository, cluster }), {
    next: {
      summary: t('commands.repo.delete.kubeNotSupportedNext'),
      options: [
        {
          description: t('commands.repo.delete.kubeNextDown'),
          run: `rdc repo down ${repository}`,
        },
      ],
    },
  });
}

/**
 * Handle the repo delete action body (spec 03 §5.4): derive the machine (and the
 * kube arm) from the ref's placement, then resolve the STRICT destructive key so
 * a bare ambiguous ref fails closed (#495) rather than deleting the wrong repo.
 */
export async function handleRepoDelete(
  ref: string,
  options: {
    archiveConfig?: boolean;
    purgeBackups?: boolean;
    now?: boolean;
    oldDisk?: boolean;
    yes?: boolean;
    debug?: boolean;
    skipRouterRestart?: boolean;
    dryRun?: boolean;
  }
): Promise<void> {
  try {
    if (options.oldDisk) {
      const { deleteOldDisk } = await import('./repo-delete-old-disk.js');
      await deleteOldDisk(ref, options);
      return;
    }
    // One that lies aside already is found by its record in the archive.
    const { assertOnePlace, deleteArchivedAside, findArchivedAside } = await import(
      './repo-delete-aside.js'
    );
    const aside = await findArchivedAside(ref);
    if (aside !== undefined) {
      await deleteArchivedAside(aside, options);
      return;
    }
    // A copy that a push left on another machine goes there alone.
    const { deletedAsPushed } = await import('./repo-delete-pushed.js');
    if (await deletedAsPushed(ref, options)) return;
    // A repo whose machine left the config has nothing to reach: its delete is config-only (#80f7476a).
    const { deleteAgain, deleteOnGoneMachine, goneMachineOf } = await import(
      './repo-delete-machine-gone.js'
    );
    const goneMachine = await goneMachineOf(ref);
    if (goneMachine !== undefined) {
      await deleteOnGoneMachine(ref, goneMachine, options);
      return;
    }
    // Converge-to-absent (#45/#95): delete RETAINS the config family by design ("may exist on other machines"), so a delete whose image is already gone is a legitimate sequence, resolve with absentOk and skip the machine dispatch on a definite absence instead of refusing with exit 12.
    const { name, repoKey, machineName, kubeCluster, imageAbsent } = await resolveRepoRef(ref, {
      absentOk: true,
    });
    if (kubeCluster !== undefined) throw kubeDeleteRefusal(repoKey, kubeCluster);
    const { key: target, config: repoConfig } = await configService.resolveDestructiveTarget(
      repoKey,
      ({ key }) => deleteAgain(ref, key, options)
    );
    // Refused before anything is deleted: a fork's lineage is its parent's, and a purge would take the parent's backups with it.
    if (options.purgeBackups && isFork(repoConfig)) {
      throw new ValidationError(t('commands.repo.delete.purgeForkRefused', { repository: target }));
    }
    const kind = await kindOf(repoConfig);
    const now = !!options.now;
    if (kind !== 'copy' && now) await assertPersonDeletesNow(target, machineName, options.dryRun);
    if (kind === 'original' && !now && !imageAbsent && options.purgeBackups)
      throw purgeNeedsNow(target, repoConfig);
    if (now && parseRef(ref).place === undefined) {
      await assertOnePlace(target, machineName, repoConfig.repositoryGuid);
    }
    if (options.purgeBackups) {
      await assertPurgeHitsNoOther(target, machineName, repoConfig.repositoryGuid);
      warnOfGuests(target, await guestsOf(repoConfig.repositoryGuid));
    }

    // A definite absence skips the machine dispatch, so the ID is only needed when the image is there.
    if (!imageAbsent) {
      const datastore = await recordedDatastoreMount(target);
      await ensureRepositoryNetworkId(target, {
        machine: machineName,
        ...(datastore !== undefined && { datastore }),
        ...(kubeCluster !== undefined && { kubeCluster }),
      });
    }

    if (options.dryRun) {
      outputService.print(
        {
          dryRun: true,
          repository: target,
          machine: machineName,
          guid: repoConfig.repositoryGuid,
          archiveConfig: !!options.archiveConfig,
          purgeBackups: !!options.purgeBackups,
          // null: only the machine can tell whether this one gets the week.
          now: kind === 'unsure' && !now ? null : now || kind === 'copy',
        },
        getOutputFormat()
      );
      return;
    }

    if (!options.yes) {
      const { askConfirm } = await import('../utils/prompt.js');
      const about = { repository: target, machine: machineName };
      const question =
        kind === 'original' && !now
          ? t('commands.repo.delete.confirmWeek', about)
          : t('commands.repo.delete.confirm', about);
      // A copy gets no week, and after a move its old disk on the other machine does not have what came since.
      const { kept } = await otherPlaces(repoConfig.repositoryGuid, machineName);
      const isCopy = kind !== 'original' && kept.length > 0;
      const confirmed = await askConfirm(
        isCopy ? `${t('commands.repo.delete.copyLoses', about)} ${question}` : question
      );
      if (!confirmed) {
        outputService.info(t('status.cancelled'));
        return;
      }
    }

    await endTemporaryFork(target, repoConfig.repositoryGuid, options.debug);
    outputService.info(
      t('commands.repo.delete.starting', { repository: target, machine: machineName })
    );

    const printResult = (answer?: object) =>
      printRepoResult({
        answer,
        repository: target,
        repositoryGuid: repoConfig.repositoryGuid,
        machine: machineName,
        action: 'delete',
      });

    const about = {
      repository: target,
      guid: repoConfig.repositoryGuid,
      machine: machineName,
      imageAbsent: !!imageAbsent,
      isOriginal: kind === 'original',
      debug: options.debug,
    };
    let call =
      kind === 'copy' ? await copyDeleteCall(about) : await originalDeleteCall({ ...about, now });
    if (call?.keeps && options.purgeBackups) throw purgeNeedsNow(target, repoConfig);

    // The image is really gone, neither in its place nor aside: converge straight to the config-side completion (retention/archive messaging).
    if (call === undefined) {
      await handleDeleteSuccess(
        target,
        machineName,
        repoConfig,
        !!options.archiveConfig,
        { success: true, stdout: '', stderr: '', exitCode: 0, durationMs: 0 },
        name,
        !!options.purgeBackups,
        now
      );
      if (options.purgeBackups) await endWherePurgeIsLeft(target, repoConfig);
      printResult();
      return;
    }

    // One job; the settlement (SSH cleanup, config entry, schedules, cloud backups, licence) is its success step, so a ticket handed back early records nothing that has not happened.
    const datastore = await recordedDatastoreMount(target);
    const meant: Meant = { name: target, record: repoConfig, machine: machineName, datastore };
    const runDelete = (call: DeleteCall, confirmed = false) =>
      runCommandJob(
        'repo delete',
        {
          functionName: call.functionName,
          ...(kind !== 'copy' && logForAi()),
          machineName,
          ...(kubeCluster !== undefined && { kubeCluster }),
          // #74, the asymmetric half: `repository_create` above already declares the datastore it recorded, and delete said nothing, so a repo created on a named datastore could not be deleted from it, renet looking for the image on the machine's default.
          datastore,
          params: {
            repository: target,
            ...(call.now && { now: true }),
            ...expectFor(call.functionName, meant, confirmed),
          },
          debug: options.debug,
          skipRouterRestart: options.skipRouterRestart,
        },
        [
          planStep('settleRepoDelete', {
            repo: target,
            machine: machineName,
            originalRef: name,
            archiveConfig: !!options.archiveConfig,
            purgeBackups: !!options.purgeBackups,
            keeps: call.keeps,
            now: call.now,
          }),
        ]
      ).catch((error: unknown) => {
        if (saysWeekUnknown(error instanceof Error ? error.message : String(error))) {
          throw weekUnknown(machineName);
        }
        throw error;
      });
    let outcome = await runDelete(call);
    if (outcome.kind === 'finished' && isCopyAfterAll(kind, outcome.result)) {
      call = COPY_AT_ONCE;
      outcome = await runDelete(call);
    }
    if (outcome.kind === 'finished' && (await saysTheyAreMeant(outcome.result, meant))) {
      outcome = await runDelete(call, true);
    }
    if (outcome.kind === 'finished' && !outcome.result.success) {
      const refused = await withCode(outcome.result, meant);
      if (renderDeleteRefusal(target, machineName, refused, true)) return;
    }
    if (settleRepoJob('repo delete', outcome, t('commands.repo.delete.failed'))) {
      if (options.purgeBackups) await endWherePurgeIsLeft(target, repoConfig);
      const { stdout } = outcome.result;
      const next = call.now && {
        next: eraseKeyNext(target, repoConfig.repositoryGuid, !!options.archiveConfig),
      };
      const kept = readKeepAnswer(stdout, repoConfig.repositoryGuid);
      printResult(
        kept
          ? { ...answerFor(kept), next: bringBackNext(target, machineName) }
          : { ...readNowAnswer(stdout), ...next }
      );
    }
  } catch (error) {
    handleError(error);
  }
}
