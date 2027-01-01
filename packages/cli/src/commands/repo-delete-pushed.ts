/**
 * `repo delete <name>@<machine>` of a copy that `repo push` left there. The repository itself stays where the config has it.
 *
 * The machine decides what a copy gets: one that it can prove to be a fork goes at once, and every other one lies aside there for at
 * least seven days. The disk is addressed by its GUID, and it is looked at once more right before the delete.
 */

import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import type { ExecuteResult } from '../services/executor/types.js';
import type { DeleteKeepAnswer } from '../services/repo/deleted-contract.js';
import { nowCommand } from '../services/repo/deleted-refusal.js';
import {
  earliestEnd,
  IS_A_COPY,
  keptAnswerOf,
  readKeepAnswer,
  readRefusal,
  saysWeekUnknown,
  weekUnknown,
} from '../services/repo/deleted-week.js';
import { type Where, whereIsDisk } from '../services/repo/disk-whereabouts.js';
import { deleteCommand, exactRef } from '../services/repo/exact-ref.js';
import { configMachines } from '../services/repo/kept-disks.js';
import { clearPushBases } from '../services/repo/push-bases.js';
import {
  type CopyDisk,
  findPushedCopy,
  forgetPush,
  lookAtCopy,
  type PushedCopy,
  pushedTo,
} from '../services/repo/pushed-copy.js';
import { andForPerson, isAiAsking, logForAi } from '../utils/ai-asking.js';
import { stateMismatch } from '../utils/cli-exit-error.js';
import { getOutputFormat, ValidationError } from '../utils/errors.js';
import { renderLocalExecutionFailure } from '../utils/local-execution-failures.js';
import { personOnly } from '../utils/person-only.js';
import { utcTime } from '../utils/utc-time.js';
import { assertHomeElsewhere, isForPersonAlone, refuseService } from './pushed-copy-rules.js';
import { deleteAsMeant } from './repo-delete-expected.js';
import { isFork } from './repo-delete-settle.js';
import {
  answerFor,
  assertPersonDeletesNow,
  kindOf,
  noEndOfWeek,
  renderDeleteRefusal,
} from './repo-delete-week.js';
import { printRepoResult } from './repo-job-outcome.js';

interface PushedDeleteOptions {
  archiveConfig?: boolean;
  purgeBackups?: boolean;
  now?: boolean;
  yes?: boolean;
  debug?: boolean;
  dryRun?: boolean;
}

/** Delete the pushed copy that `ref` means. False when it means none. */
export async function deletedAsPushed(ref: string, options: PushedDeleteOptions): Promise<boolean> {
  const copy = await findPushedCopy(ref);
  if (copy === undefined) return false;
  await assertMayAsk(copy, options);
  const isGone = !(await configMachines()).includes(copy.machine);
  await (isGone ? dropRecord(copy, options) : deleteCopy(copy, options));
  return true;
}

/** Who may, and with which options: all that is known without a machine. */
async function assertMayAsk(copy: PushedCopy, options: PushedDeleteOptions): Promise<void> {
  const { key, home, machine } = copy;
  const about = { repository: key, home, machine };
  refuseService(copy, deleteCommand(await exactRef(key), machine));
  if (options.archiveConfig || options.purgeBackups) {
    throw new ValidationError(t('commands.repo.delete.pushed.copyAlone', about));
  }
  if (options.now) await assertPersonDeletesNow(key, machine, options.dryRun);
  if (await isForPersonAlone(copy)) {
    throw personOnly(t('commands.repo.delete.pushed.personOnly', about), {
      details: ['AGENT_BLOCKED'],
    });
  }
}

/** Every config of this computer has its home elsewhere, no move is open, and the disk is not in use. */
async function assertMayGo(copy: PushedCopy, debug?: boolean): Promise<CopyDisk> {
  await assertHomeElsewhere(copy);
  return await lookAtCopy(copy, debug);
}

/** What becomes of the repository itself, first, so that nobody takes the one for the other. */
async function questionFor(copy: PushedCopy, where: Where, now: boolean): Promise<string> {
  const { key: repository, record, home, machine } = copy;
  const about = { repository, home, machine };
  const others = pushedTo(record).filter((one) => one !== machine && one !== home);
  const kept = (await kindOf(record)) === 'copy' ? 'endCopy' : 'endWeek';
  const end = now ? 'endNow' : kept;
  return [
    t(`commands.repo.delete.pushed.home.${where}`, about),
    ...(where === 'gone' && others.length === 0
      ? [t('commands.repo.delete.pushed.home.last', about)]
      : []),
    t(`commands.repo.delete.pushed.${end}`, about),
    t('commands.repo.delete.pushed.meanwhile', about),
    t('commands.repo.delete.pushed.confirm', about),
  ].join(' ');
}

async function saysYes(question: string, { yes }: PushedDeleteOptions): Promise<boolean> {
  if (yes) return true;
  const { askConfirm } = await import('../utils/prompt.js');
  if (await askConfirm(question)) return true;
  outputService.info(t('status.cancelled'));
  return false;
}

async function deleteCopy(copy: PushedCopy, options: PushedDeleteOptions): Promise<void> {
  const { key: repository, record, home, machine } = copy;
  const guid = record.repositoryGuid;
  const now = options.now === true;
  const first = await assertMayGo(copy, options.debug);
  const where = await whereIsDisk(repository, guid, home);
  if (options.dryRun) {
    const about = { repository, machine, guid, home, pushedCopy: true, disk: first.is, now };
    outputService.print({ dryRun: true, ...about }, getOutputFormat());
    return;
  }
  // A disk that is gone or lies aside already loses nothing, so nobody is asked.
  if (first.is === 'there' && !(await saysYes(await questionFor(copy, where, now), options))) {
    return;
  }
  const disk = first.is === 'there' ? await assertMayGo(copy, options.debug) : first;
  const kept = disk.is === 'there' ? await run(copy, disk, options) : answerOf(disk);
  if (kept === 'refused') return;
  await settle(copy, where, kept);
  const answer = kept && { answer: answerFor(kept) };
  printRepoResult({ repository, repositoryGuid: guid, machine, action: 'delete', ...answer });
}

const answerOf = (disk: CopyDisk): DeleteKeepAnswer | undefined =>
  disk.is === 'aside' ? keptAnswerOf(disk.entry) : undefined;

/** The delete itself. Answers the end of the week when the machine keeps the disk, and nothing when it is gone. */
async function run(
  copy: PushedCopy,
  { datastore }: { datastore?: string },
  { now, debug }: PushedDeleteOptions
): Promise<DeleteKeepAnswer | 'refused' | undefined> {
  const { key: name, record, machine } = copy;
  const guid = record.repositoryGuid;
  const meant = { name, record, machine, datastore };
  const call = (functionName: string): Promise<ExecuteResult> =>
    deleteAsMeant(meant, functionName, (expect) =>
      getExecutor().execute({
        functionName,
        machineName: machine,
        ...(datastore !== undefined && { datastore }),
        // The machine finds the network of the copy itself: the one in the config is that of the repository at its own place.
        params: { repository: guid, network_id: 0, ...(now && { now: true }), ...expect },
        ...logForAi(),
        debug,
      })
    );
  outputService.info(t('commands.repo.delete.pushed.starting', { repository: name, machine }));
  let result = await call(now ? 'repository_delete' : 'repository_delete_keep');
  if (saysWeekUnknown(result.error, result.stderr, result.stdout)) throw weekUnknown(machine);
  // Only the machine can prove a fork, and then it keeps none for a week.
  if (!result.success && readRefusal(result)?.code === IS_A_COPY) {
    result = await call('repository_delete');
  }
  if (!result.success) {
    if (!renderDeleteRefusal(name, machine, result)) {
      renderLocalExecutionFailure(result, t('commands.repo.delete.failed'));
    }
    return 'refused';
  }
  const kept = readKeepAnswer(result.stdout, guid);
  if (kept) return kept;
  // A success alone says nothing: the machine is asked whether the disk is gone.
  const after = await lookAtCopy(copy, debug);
  if (after.is === 'there') throw await noEndOfWeek(name, machine, guid, datastore);
  return answerOf(after);
}

/** Say what became of the copy, take the machine out of the record, and archive the entry of a fork whose last disk is gone. */
async function settle(copy: PushedCopy, where: Where, kept?: DeleteKeepAnswer): Promise<void> {
  const { key: repository, record, machine } = copy;
  const about = { repository, machine };
  if (kept) {
    const asideUntil = utcTime(earliestEnd(kept));
    const aside = { asideUntil, asideOn: machine, asideIn: kept.datastore };
    await saved(copy, () =>
      configService.setArchivedAside([{ guid: record.repositoryGuid, machine, aside }])
    );
    outputService.success(t('commands.repo.delete.pushed.kept', { ...about, when: asideUntil }));
    if (!isAiAsking()) {
      const command = nowCommand(await exactRef(repository), machine);
      outputService.info(t('commands.repo.delete.keptRoomNow', { command }));
    }
  } else {
    outputService.success(t('commands.repo.delete.pushed.deleted', about));
  }
  await forget(copy, where);
}

/** A config that cannot be written leaves the record, and the same command settles it. */
async function saved<T>({ key, machine }: PushedCopy, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const command = deleteCommand(await exactRef(key), machine);
    const about = { repository: key, machine, reason, command };
    throw stateMismatch(t('commands.repo.delete.pushed.notRecorded', about));
  }
}

async function forget(copy: PushedCopy, where: Where): Promise<void> {
  const { key: repository, record, home, machine } = copy;
  // Before the push record goes, which is all that names them.
  await clearPushBases({ name: repository, guid: record.repositoryGuid, only: machine });
  const others = await saved(copy, () => forgetPush(copy));
  if (where === 'there' || others.some((one) => one !== home)) return;
  if (where === 'gone' && isFork(record)) {
    await saved(copy, () => configService.archiveRepository(repository));
    outputService.info(t('commands.repo.delete.archived', { repository }));
    outputService.info(t('commands.repo.delete.restoreHint', { guid: record.repositoryGuid }));
    return;
  }
  const command = deleteCommand(await exactRef(repository));
  const key = where === 'gone' ? 'originalStays' : 'entryStays';
  outputService.info(
    andForPerson(
      t(`commands.repo.delete.pushed.${key}`, { repository, home }),
      t(`commands.repo.delete.pushed.${key}Next`, { command })
    )
  );
}

/** The machine is not in the config any more, so nothing can be deleted there. The record of the copy goes, and with the last one of a fork whose own disk is gone, its entry is archived. */
async function dropRecord(copy: PushedCopy, options: PushedDeleteOptions): Promise<void> {
  const { key: repository, record, home, machine } = copy;
  const guid = record.repositoryGuid;
  const about = { repository, machine };
  if (options.dryRun) {
    const facts = { repository, machine, machineGone: true, guid, home, pushedCopy: true };
    outputService.print({ dryRun: true, ...facts }, getOutputFormat());
    return;
  }
  if (!(await saysYes(t('commands.repo.delete.pushed.confirmRecord', about), options))) return;
  const where = await whereIsDisk(repository, guid, home);
  await forget(copy, where);
  outputService.success(t('commands.repo.delete.pushed.recordDropped', about));
  printRepoResult({ repository, repositoryGuid: guid, machine, action: 'delete' });
}
