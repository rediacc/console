/**
 * `repo delete` of an original: which call the machine gets, and what is said of the week.
 *
 * An original is set aside for at least seven days, and `--now` deletes it at once. A copy goes at once. The
 * settlement is in repo-create-delete-teardown.ts.
 */

import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext } from '../services/core/request-context.js';
import type { BusyWith } from '../services/executor/busy.js';
import type { ExecuteResult } from '../services/executor/types.js';
import type {
  DeletedListAnswer,
  DeleteKeepAnswer,
  DeleteRefusal,
} from '../services/repo/deleted-contract.js';
import { nowCommand, refusalSentence } from '../services/repo/deleted-refusal.js';
import {
  earliestEnd,
  entryOf,
  IS_A_COPY,
  KEPT_AS_ANOTHER_NAME,
  listDeleted,
  NOT_AS_EXPECTED,
  readRefusal,
  saysWeekUnknown,
  weekUnknown,
} from '../services/repo/deleted-week.js';
import { deleteCommand, exactRef, keyRef } from '../services/repo/exact-ref.js';
import { configMachines, livesOn } from '../services/repo/kept-disks.js';
import { machineWords } from '../services/repo/machine-words.js';
import { olderDiskOf, saysOlderDisk, twoDisksAtDelete } from '../services/repo/two-disks.js';
import { askUnfinished } from '../services/repo/unfinished-move.js';
import { type NextAction } from '../types/errors.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { isApprovedRun, withoutPasskey } from '../utils/approved-run.js';
import { CliExitError, stateMismatch } from '../utils/cli-exit-error.js';
import { ValidationError } from '../utils/errors.js';
import { formatBytes } from '../utils/format.js';
import { renderLocalExecutionFailure } from '../utils/local-execution-failures.js';
import { isOpsVmMachine } from '../utils/ops-vm.js';
import { personOnly } from '../utils/person-only.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { utcTime } from '../utils/utc-time.js';
import { purgeByIdCommand } from './repo-delete-backups-left.js';
import { type DeletedRepoConfig, isFork } from './repo-delete-settle.js';

/** The machine's part of a delete: one call, or none when the machine has nothing of it any more. */
export type DeleteCall =
  | { functionName: 'repository_delete' | 'repository_delete_end'; now: boolean; keeps: false }
  | { functionName: 'repository_delete_keep'; now: false; keeps: true };

/**
 * `unsure`: the record names an app that this config does not have. That is a copy whose app was forgotten, or an app that
 * an older rdc restored, which is an original. renet decides then: without proof of a copy it takes the week.
 */
export type DeletedKind = 'original' | 'copy' | 'unsure';

export async function kindOf(record: DeletedRepoConfig): Promise<DeletedKind> {
  if (!isFork(record)) return 'original';
  const all = await configService.listRepositories();
  return all.some((r) => r.config.repositoryGuid === record.grandGuid) ? 'copy' : 'unsure';
}

const KEEP: DeleteCall = { functionName: 'repository_delete_keep', now: false, keeps: true };

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Only a person deletes an original at once: an AI is refused, whatever approval comes with the call. A served request needs the
 * approval of a person for this exact run, and a caller that its route knows as no agent. The token alone can be in the hands
 * of a program, so without both only the preview runs.
 *
 * On a test VM of the ops fleet, known by its address in this config (utils/ops-vm.ts), an agent at the terminal may, as with
 * the other protections: those machines are for development alone. A served request never, over MCP neither.
 */
export async function assertPersonDeletesNow(
  repository: string,
  machine: string,
  preview = false
): Promise<void> {
  const request = currentRequestContext();
  if (isAiAsking()) {
    if (request === undefined && (await isOpsVmMachine(machine))) return;
    throw personOnly(t('commands.repo.delete.nowAgentRefused', { repository }), {
      details: ['AGENT_BLOCKED'],
    });
  }
  if (request === undefined || preview) return;
  if (request.agent === false && isApprovedRun(request)) return;
  throw withoutPasskey(request, t('commands.repo.delete.nowServedRefused', { repository }));
}

/** The backups stay for as long as the repository can come back. The delete moves its entry to the archive, so the id is named. */
export function purgeNeedsNow(repository: string, record: DeletedRepoConfig): ValidationError {
  const command = purgeByIdCommand(record.grandGuid ?? record.repositoryGuid);
  return new ValidationError(t('commands.repo.delete.purgeNeedsNow', { repository, command }));
}

interface DeleteTarget {
  repository: string;
  guid: string;
  machine: string;
  /** The disk is not in the listing of the datastore. */
  imageAbsent: boolean;
  /** It is no copy of another one. */
  isOriginal: boolean;
  debug?: boolean;
}

const unlisted = ({ repository, machine }: DeleteTarget, reason: string): CliExitError =>
  stateMismatch(t('commands.repo.delete.asideUnlisted', { repository, machine, reason }));

/** What the machine says of this one, in the datastore where the config has it. */
async function askAbout(target: DeleteTarget): Promise<DeletedListAnswer> {
  const { repository, guid, machine, debug } = target;
  const datastore = await recordedDatastoreMount(repository);
  return await listDeleted(machine, { repository: guid, datastore, debug }).catch(
    (error: unknown) => {
      throw error instanceof CliExitError ? error : unlisted(target, machineWords(reasonOf(error)));
    }
  );
}

/**
 * Refuse unless the machine says of this very one that it does not have it. An empty list alone proves nothing: a datastore
 * that is not mounted has one too.
 */
async function assertGone(
  target: DeleteTarget,
  { error, lives }: DeletedListAnswer
): Promise<void> {
  const { repository, machine } = target;
  if (lives === true) {
    throw stateMismatch(t('commands.repo.delete.stillThere', { repository, machine }));
  }
  if (error !== null) throw unlisted(target, machineWords(error));
  if (lives !== false) throw unlisted(target, t('services.move.noWord'));
  // The app itself is the first that arrives, so only a copy can still be on its way.
  if (!target.isOriginal) await assertNotOnItsWay(target);
  await assertNotElsewhere(target);
}

/**
 * The config has one place for an app and its forks, and one of them can live on another machine all the same. Its entry has the only
 * key of that disk, so what one machine does not have is no reason to give it up. For a copy a machine that does not answer is one
 * too; an app has its note on the machine that it was deleted on, and that one has answered.
 */
async function assertNotElsewhere({
  repository,
  guid,
  machine,
  isOriginal,
}: DeleteTarget): Promise<void> {
  const others = (await configMachines()).filter((one) => one !== machine);
  const silent: string[] = [];
  const has = await Promise.all(
    others.map((one) =>
      livesOn(guid, one).catch(() => {
        silent.push(one);
        return false;
      })
    )
  );
  const there = others.find((_, i) => has[i]);
  if (there !== undefined) {
    throw stateMismatch(t('commands.repo.delete.livesThere', { repository, machine, there }), {
      next: {
        summary: t('commands.repo.delete.livesThereNext'),
        options: [
          {
            description: t('commands.repo.undelete.wayBackDelete', { there }),
            run: deleteCommand(await exactRef(repository), there),
          },
        ],
      },
    });
  }
  if (!isOriginal && silent.length > 0) {
    const machines = silent.join(', ');
    throw stateMismatch(t('commands.repo.delete.copyUnknown', { repository, machine, machines }));
  }
}

/** After a move that broke off, the config has the copies at the target already, and one can still lie on the old machine. */
async function assertNotOnItsWay({ repository, guid, machine }: DeleteTarget): Promise<void> {
  const app = repository.split(':')[0];
  const family = (await configService.getCurrent())?.resources?.repositories?.[app]?.tags ?? {};
  const guids = [guid, ...Object.values(family).map((one) => one.repositoryGuid)];
  const { unfinished, silent } = await askUnfinished(guids, machine);
  if (unfinished) {
    const about = { repository, machine, from: unfinished.from };
    throw stateMismatch(t('commands.repo.delete.copyOnItsWay', about), {
      next: {
        summary: t('commands.repo.delete.copyOnItsWayNext'),
        options: [
          {
            description: t('commands.repo.delete.copyOnItsWayFinish'),
            run: `rdc repo migrate ${app} --to ${machine}`,
          },
        ],
      },
    });
  }
  if (silent.length > 0) {
    const machines = silent.join(', ');
    throw stateMismatch(t('commands.repo.delete.copyUnknown', { repository, machine, machines }));
  }
}

/**
 * The call that deletes an original, or undefined when it is really gone. A disk that is not in its place proves nothing:
 * it can lie aside. So the machine is asked, and one that cannot say settles nothing.
 */
export async function originalDeleteCall(
  target: DeleteTarget & { now: boolean }
): Promise<DeleteCall | undefined> {
  const { guid, imageAbsent, now } = target;
  if (!imageAbsent && !now) return KEEP;
  const list = await askAbout(target);
  const older = olderDiskOf(list, guid);
  if (older) throw twoDisksAtDelete(target, older);
  if (entryOf(list, guid)) {
    // Its place is not empty by the listing, so without a clear word the one in use could be meant.
    if (!imageAbsent && list.lives !== false) throw unlisted(target, t('services.move.noWord'));
    // Asked again without --now, renet answers with the first date, or finishes a move that was cut off.
    return now ? { functionName: 'repository_delete_end', now, keeps: false } : KEEP;
  }
  if (!imageAbsent) return { functionName: 'repository_delete', now, keeps: false };
  await assertGone(target, list);
  return undefined;
}

/** A copy goes at once: only an original gets the week. */
export const COPY_AT_ONCE: DeleteCall = {
  functionName: 'repository_delete',
  now: false,
  keeps: false,
};

/** The call that deletes a copy, or undefined when it is really gone, by the same word of the machine. */
export async function copyDeleteCall(target: DeleteTarget): Promise<DeleteCall | undefined> {
  if (!target.imageAbsent) return COPY_AT_ONCE;
  const list = await askAbout(target);
  if (entryOf(list, target.guid)) {
    const { repository, machine } = target;
    throw stateMismatch(t('commands.repo.delete.copyAside', { repository, machine }), {
      next: {
        summary: t('commands.repo.undelete.notFoundNext'),
        options: [
          { description: t('commands.repo.undelete.seeList'), run: 'rdc repo deleted list' },
        ],
      },
    });
  }
  await assertGone(target, list);
  return undefined;
}

/**
 * renet has refused the week for what the config was `unsure` about, since it has the proof of a copy. Only a renet that knows
 * the week can say so, and then the copy may go at once.
 */
export function isCopyAfterAll(kind: DeletedKind, result: ExecuteResult): boolean {
  return kind === 'unsure' && !result.success && readRefusal(result)?.code === IS_A_COPY;
}

/** What the machine's list says of a repository whose delete came back without an end of the week. */
async function whatTheListSays(
  machine: string,
  guid: string,
  datastore: string | undefined
): Promise<string> {
  try {
    const list = await listDeleted(machine, { repository: guid, datastore });
    const entry = entryOf(list, guid);
    if (list.lives === true) return t('commands.repo.delete.foundLives');
    if (entry?.until) {
      return t('commands.repo.delete.foundAside', { until: utcTime(entry.until) });
    }
    if (entry) return t('commands.repo.delete.foundAsideNoEnd');
    if (list.error !== null) {
      return t('commands.repo.delete.foundUnknown', { reason: machineWords(list.error) });
    }
    if (list.lives !== false) {
      return t('commands.repo.delete.foundUnknown', { reason: t('services.move.noWord') });
    }
    return t('commands.repo.delete.foundNothing');
  } catch (error) {
    return t('commands.repo.delete.foundUnknown', { reason: machineWords(reasonOf(error)) });
  }
}

/**
 * The error of a delete that should have kept the repository and did not say until when. `datastore`: the mount where it lies;
 * without it, where the config has it.
 */
export async function noEndOfWeek(
  repository: string,
  machine: string,
  guid: string,
  datastore?: string
): Promise<CliExitError> {
  const mount = datastore ?? (await recordedDatastoreMount(repository));
  const found = await whatTheListSays(machine, guid, mount);
  return stateMismatch(t('commands.repo.delete.noEndOfWeek', { repository, machine, found }));
}

/** An answer of the machine as data: for an AI without the free text, but for the ports, which name nothing else. */
export function answerFor(answer: object): object {
  if (!isAiAsking()) return answer;
  const free = Object.keys(answer).filter((key) => FREE_TEXT.has(key));
  return { ...answer, ...Object.fromEntries(free.map((key) => [key, null])) };
}
const FREE_TEXT: ReadonlySet<string> = new Set(['problemText', 'reason', 'message']);

/** Neither an AI, nor a served request, which cannot ask for a delete at once. */
const isPersonHere = (): boolean => currentRequestContext() === undefined && !isAiAsking();

/** The way back within the week, for a person and an AI alike. With the machine, since after a move the name alone can mean another. */
export function bringBackNext(repository: string, machine: string): Required<NextAction> {
  return {
    summary: t('commands.repo.delete.bringBack', { repository }),
    options: [
      {
        description: t('commands.repo.delete.bringBackRun'),
        run: `rdc repo undelete ${keyRef(repository)}@${machine}`,
      },
    ],
  };
}

/** An hour less than seven days: the clock of the machine and this one are not the same. */
const WEEK_MS = 7 * 86_400_000 - 3_600_000;

/** Whether a new week ends sooner than was promised, by the clock of this computer. */
const isShortWeek = (answer: DeleteKeepAnswer): boolean =>
  Date.parse(earliestEnd(answer)) - Date.now() < WEEK_MS;

/** Say that the repository is kept, until when at the earliest, and what that means for the room and the backups. */
export function sayKeptAside(repository: string, machine: string, answer: DeleteKeepAnswer): void {
  const about = { repository, machine, when: utcTime(earliestEnd(answer)) };
  outputService.success(
    answer.alreadyAside
      ? t('commands.repo.delete.keptAlready', about)
      : t('commands.repo.delete.kept', about)
  );
  if (!answer.alreadyAside && isShortWeek(answer)) {
    outputService.warn(t('commands.repo.delete.keptShort', about));
  }
  outputService.info(
    typeof answer.sizeOnlyHere === 'number'
      ? t('commands.repo.delete.keptRoomSize', { size: formatBytes(answer.sizeOnlyHere) })
      : t('commands.repo.delete.keptRoom')
  );
  const { summary, options } = bringBackNext(repository, machine);
  outputService.info(`${summary} ${options.map(({ run }) => run).join(' ')}`);
  if (answer.reservedPortsText) outputService.info(answer.reservedPortsText);
  if (answer.problem) {
    const said = isAiAsking() ? null : answer.problemText;
    outputService.warn(said ?? t('commands.repo.delete.keptProblem', { repository, machine }));
  }
  if (isPersonHere()) {
    const command = nowCommand(keyRef(repository), machine);
    outputService.info(t('commands.repo.delete.keptRoomNow', { command }));
  }
}

/**
 * After a delete at once the disk key is still in the config, on purpose: it can be the only one for a copy or a backup
 * elsewhere. So what erases it as well is named, and left to the person. `archived`: the entry is in the archive.
 */
export function eraseKeyNext(
  repository: string,
  guid: string,
  archived: boolean
): Required<NextAction> {
  // By the GUID: a purge takes every tag of a bare name, and refuses when there is more than one.
  const purge = `rdc repo admin archive purge ${guid}`;
  const run = archived
    ? purge
    : `${deleteCommand(keyRef(repository), undefined, '--archive-config --yes')} && ${purge}`;
  return {
    summary: t('commands.repo.delete.eraseKey', { repository }),
    options: [{ description: t('commands.repo.delete.eraseKeyRun'), run }],
  };
}

export function sayEraseKey(repository: string, guid: string, archived: boolean): void {
  const { summary, options } = eraseKeyNext(repository, guid, archived);
  outputService.info(`${summary} ${options.map(({ run }) => run).join(' ')}`);
}

/** The machine takes a person's word against its own proof. rdc sends it only to the machine where the config has the app. */
function copyOrApp(repository: string, machine: string, isAtHome: boolean): string[] {
  const disagree = t('commands.repo.delete.copyOrApp', { repository, machine });
  if (!isAtHome || !isPersonHere()) return [disagree];
  const command = `rdc repo policy set ${keyRef(repository)} --lineage original`;
  return [disagree, t('commands.repo.delete.copyIsApp', { command })];
}

/** What to do after a refusal. `isAtHome`: the config has it on this machine. A delete at once is named in one case only: the disk is too full for the note of a week. */
export function refusalGuidance(
  repository: string,
  machine: string,
  refusal: DeleteRefusal,
  isAtHome = false
): string | undefined {
  const lines: string[] = [];
  if (refusal.appStopped) {
    lines.push(t('commands.repo.delete.appStopped', { command: `rdc repo up ${repository}` }));
  }
  if (refusal.code === 'no_room_for_note' && isPersonHere()) {
    const command = nowCommand(keyRef(repository), machine);
    lines.push(t('commands.repo.delete.noRoomForNote', { command }));
  }
  if (refusal.code === IS_A_COPY) lines.push(...copyOrApp(repository, machine, isAtHome));
  if (refusal.code === NOT_AS_EXPECTED || refusal.code === KEPT_AS_ANOTHER_NAME) {
    lines.push(
      isPersonHere()
        ? t('commands.repo.delete.configIsOld', {
            command: `rdc repo policy set ${repository} --lineage`,
          })
        : t('commands.repo.delete.configIsOldForAi')
    );
  }
  return lines.length > 0 ? lines.join(' ') : undefined;
}

/** A failed delete as the one who asks may hear it: for an AI without the text and the log of the machine. */
export function failureFor(
  repository: string,
  machine: string,
  result: ExecuteResult
): Partial<ExecuteResult> & Pick<ExecuteResult, 'exitCode'> {
  if (!isAiAsking()) return result;
  const error = t('commands.repo.delete.failedForAi', {
    repository,
    machine,
    command: deleteCommand(keyRef(repository), machine),
  });
  return { exitCode: result.exitCode, errorCode: result.errorCode, error };
}

const busyOf = ({ code }: DeleteRefusal, by: BusyWith): BusyWith | undefined =>
  code === 'busy' ? by : undefined;

/** Throw what needs another command first: a newer engine, or the word of a person about an older disk beside the app. */
function assertDecided(repository: string, machine: string, result: ExecuteResult): void {
  if (saysWeekUnknown(result.error, result.stderr, result.stdout)) throw weekUnknown(machine);
  const refusal = readRefusal(result);
  if (saysOlderDisk(refusal)) throw twoDisksAtDelete({ repository, machine }, refusal ?? {});
}

/** Say why renet did not delete, with its own code and words. False when the failure is of another kind. */
export function renderDeleteRefusal(
  repository: string,
  machine: string,
  result: ExecuteResult,
  /** The config has it on this machine. */
  isAtHome = false
): boolean {
  assertDecided(repository, machine, result);
  const refusal = readRefusal(result);
  if (!refusal) {
    if (!isAiAsking()) return false;
    const failure = failureFor(repository, machine, result);
    renderLocalExecutionFailure(failure, failure.error ?? '');
    return true;
  }
  const guidance = refusalGuidance(repository, machine, refusal, isAtHome);
  if (guidance) outputService.info(guidance);
  const { message, ...facts } = refusal;
  const isAi = isAiAsking();
  // A code of a later renet has no sentence here: a person reads the machine's own words then.
  const unknown = isAi
    ? t('commands.repo.delete.refusedForAi', {
        ...{ repository, machine, code: refusal.code },
        command: deleteCommand(keyRef(repository), machine),
      })
    : message;
  const said = refusalSentence(refusal, repository, machine) ?? unknown;
  renderLocalExecutionFailure(
    {
      exitCode: result.exitCode,
      busyWith: busyOf(refusal, { machine, ...result.busyWith, said }),
      error: said,
      errorCode: refusal.code,
      ...(guidance && { errorGuidance: guidance }),
      data: isAi ? { ...facts, message: null } : refusal,
    },
    said
  );
  return true;
}
