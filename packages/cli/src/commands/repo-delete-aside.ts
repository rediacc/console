/**
 * `repo delete` of a repository that lies aside already, addressed by its name or its GUID.
 *
 * Its config entry is in the archive, so nothing live answers to the name. Without --now the machine is asked once more: it
 * answers with the first date, or finishes a move that was cut off. With --now a person ends the week at once.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import { asideFieldsOf } from '@rediacc/shared/config-slices';
import { t } from '../i18n/index.js';
import { parseRef } from '../services/addressing/ref-parser.js';
import { configService } from '../services/config/config-resources.js';
import { meantArchived } from '../services/config/config-resources-archive.js';
import { liveNamed } from '../services/config/live-by-name.js';
import { shortArchived, shortName } from '../services/config/short-name.js';
import { outputService } from '../services/core/output.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import type { DeleteEndAnswer, DeleteKeepAnswer } from '../services/repo/deleted-contract.js';
import { nowCommand } from '../services/repo/deleted-refusal.js';
import {
  earliestEnd,
  listDeleted,
  readKeepAnswer,
  readNowAnswer,
} from '../services/repo/deleted-week.js';
import { exactRefs } from '../services/repo/exact-ref.js';
import { configMachines, diskStateOf, recordDeletedList } from '../services/repo/kept-disks.js';
import { machineOf } from '../services/repo/machine-of.js';
import { machineWords } from '../services/repo/machine-words.js';
import { listRepoGuids, probeRepoRow } from '../services/repo/repo-mount-check.js';
import type { ArchivedRepository, RepositoryConfig } from '../types/index.js';
import { logForAi } from '../utils/ai-asking.js';
import { stateMismatch } from '../utils/cli-exit-error.js';
import { getOutputFormat, ValidationError } from '../utils/errors.js';
import { renderLocalExecutionFailure } from '../utils/local-execution-failures.js';
import { utcTime } from '../utils/utc-time.js';
import { guestsOf, warnOfGuests } from './backup-purge-others.js';
import { deleteAsMeant, type Meant } from './repo-delete-expected.js';
import { keepLeftDisk } from './repo-delete-left.js';
import { hasOther, otherPlaces, settleBackupsOf } from './repo-delete-places.js';
import { isFork } from './repo-delete-settle.js';
import { endWherePurgeIsLeft } from './repo-delete-unattended.js';
import {
  answerFor,
  assertPersonDeletesNow,
  bringBackNext,
  eraseKeyNext,
  kindOf,
  noEndOfWeek,
  purgeNeedsNow,
  renderDeleteRefusal,
  sayEraseKey,
  sayKeptAside,
} from './repo-delete-week.js';
import { severalDeleted } from './repo-deleted-ambiguous.js';
import { printRepoResult } from './repo-job-outcome.js';

interface AsideDeleteOptions {
  purgeBackups?: boolean;
  now?: boolean;
  yes?: boolean;
  debug?: boolean;
  dryRun?: boolean;
}

/** An archived record of a disk that a machine keeps. */
export interface AsideRecord {
  record: ArchivedRepository;
  machine: string;
  datastore?: string;
}

const meantBy = ({ record, machine, datastore }: AsideRecord): Meant => ({
  name: shortArchived(record),
  record,
  machine,
  datastore,
});

/** After a move, `<name> --now` could mean two disks. Only a name with its machine ends one of them. */
export async function assertOnePlace(name: string, machine: string, guid: string): Promise<void> {
  const kept = (await otherPlaces(guid, machine)).kept.map((one) => one.machine);
  if (kept.length === 0) return;
  const family = shortName(name);
  const refOf = await exactRefs();
  throw stateMismatch(
    t('commands.repo.delete.twoPlaces', { repository: family, machine, others: kept.join(', ') }),
    {
      next: {
        summary: t('commands.repo.delete.twoPlacesNext'),
        options: [
          {
            description: t('commands.repo.delete.twoPlacesInUse', { machine }),
            run: nowCommand(refOf(name), machine),
          },
          ...kept.map((old) => ({
            description: t('commands.repo.delete.twoPlacesOld', { machine: old }),
            run: nowCommand(refOf(name), old),
          })),
        ],
      },
    }
  );
}

/** The archived record that `ref` means, when nothing live has that name and a machine keeps the disk of it. */
export async function findArchivedAside(ref: string): Promise<AsideRecord | undefined> {
  if (!(await configService.getCurrent())) return undefined;
  const { name, tag, place: machine } = parseRef(ref);
  const key = tag ? `${name}:${tag}` : name;
  const live = await liveNamed(key);
  // After a move the app lives on another machine, and only `<name>@<machine>` means the old disk here.
  const home = await machineOf(live?.placement);
  if (live && (machine === undefined || home === machine)) return undefined;
  const all = await configService.listArchivedRepositories();
  const found = meantArchived(all, key, live !== undefined).flatMap((record) => {
    const aside = asideFieldsOf(record);
    if (!aside || (machine !== undefined && machine !== aside.asideOn)) return [];
    return [{ record, machine: aside.asideOn, datastore: aside.asideIn }];
  });
  if (found.length > 1) throw severalDeleted(ref, 'delete', found);
  // Without a known home, the disk on the named machine can be the app itself.
  if (found.length === 0 && live && machine !== undefined && home !== undefined) {
    return await findUnnamed({ ...live, name, tag: live.tag ?? DEFAULTS.REPOSITORY.TAG }, machine);
  }
  return found.at(0);
}

/**
 * The disk of a moved app that no record names, since the run of the move could not write one. A copy that `repo push` made is
 * none: it belongs there.
 */
async function findUnnamed(
  live: RepositoryConfig & { name: string; tag: string },
  machine: string
): Promise<AsideRecord | undefined> {
  const isPushed = Object.hasOwn(live.pushState ?? {}, machine);
  if (isPushed || !(await configMachines()).includes(machine)) return undefined;
  if (!(await listRepoGuids(machine)).has(live.repositoryGuid.toLowerCase())) return undefined;
  const now = new Date().toISOString();
  const asideLeft = t('commands.repo.delete.foundUnnamed');
  const record = { ...live, deletedAt: now, asideUntil: now, asideOn: machine, asideLeft };
  return { record, machine };
}

/** The disk is in its place, as far as this config knows: it can be the one in use, so it is asked about as a living one. */
const isInPlace = ({ record }: AsideRecord): boolean => record.asideLeft !== undefined;

/** Whether it runs; null when the machine does not say. */
async function runsThere(aside: AsideRecord, debug: boolean | undefined): Promise<boolean | null> {
  const { record, machine, datastore } = aside;
  const row = await probeRepoRow(record.repositoryGuid, machine, { datastore, debug });
  const runs = row?.containers_running;
  return typeof runs === 'boolean' ? runs : null;
}

/** What is lost, said before anything is deleted. One that can be a copy is asked about as a copy, which gets no week. */
async function questionFor(aside: AsideRecord, now: boolean, debug?: boolean): Promise<string> {
  const { record, machine } = aside;
  const about = { repository: shortArchived(record), machine };
  const confirm = t('commands.repo.delete.confirm', about);
  if (!isInPlace(aside)) return confirm;
  const isOriginal = (await kindOf(record)) === 'original';
  const runs = await runsThere(aside, debug);
  return [
    ...(runs === true ? [t('commands.repo.delete.runsThere', about)] : []),
    ...(runs === null ? [t('commands.repo.delete.runsUnknown', about)] : []),
    ...(isOriginal ? [] : [t('commands.repo.delete.copyLoses', about)]),
    isOriginal && !now ? t('commands.repo.delete.confirmWeek', about) : confirm,
  ].join(' ');
}

async function mayGoOn(aside: AsideRecord, options: AsideDeleteOptions): Promise<boolean> {
  if (options.yes) return true;
  const { askConfirm } = await import('../utils/prompt.js');
  if (await askConfirm(await questionFor(aside, options.now === true, options.debug))) return true;
  outputService.info(t('status.cancelled'));
  return false;
}

/** What `--dry-run` says. `now`: null when only the machine can tell whether this one gets the week. */
async function previewOf(aside: AsideRecord, options: AsideDeleteOptions): Promise<object> {
  const { record, machine } = aside;
  const about = { repository: shortArchived(record), machine, guid: record.repositoryGuid };
  const now = options.now === true;
  if (!isInPlace(aside)) {
    return { dryRun: true, ...about, alreadyAside: true, asideUntil: record.asideUntil, now };
  }
  const kind = await kindOf(record);
  return {
    ...{ dryRun: true, ...about, alreadyAside: false, asideUntil: null },
    now: kind === 'unsure' && !now ? null : now || kind === 'copy',
    runs: await runsThere(aside, options.debug),
  };
}

/** The record says no longer that a disk is kept, and its backups are marked from now, or go. */
async function settleEnded(aside: AsideRecord, purgeBackups: boolean): Promise<void> {
  const { record, machine } = aside;
  const guid = record.repositoryGuid;
  await configService.setArchivedAside([{ guid, machine }]);
  const repository = shortArchived(record);
  await settleBackupsOf({ repository, record, machine, purgeBackups, isInUse: false });
  if (purgeBackups) await endWherePurgeIsLeft(repository, record);
}

/** Backups go only with the last disk that they are of, and never by a fork: its snapshots are in the line of its app. */
async function assertMayPurge({ record, machine }: AsideRecord, now: boolean): Promise<void> {
  const repository = shortArchived(record);
  const guid = record.repositoryGuid;
  if (isFork(record)) {
    throw new ValidationError(t('commands.repo.delete.purgeForkRefused', { repository }));
  }
  if (!now) throw purgeNeedsNow(repository, record);
  const { live, kept } = await otherPlaces(guid, machine);
  const place = live ?? kept.at(0)?.machine;
  if (place !== undefined) {
    throw stateMismatch(t('commands.repo.delete.purgeOtherPlace', { repository, machine, place }));
  }
  warnOfGuests(repository, await guestsOf(guid));
}

/** What has to be right before the machine is asked. False when a person says no, or for a preview, which is printed. */
async function mayAsk(aside: AsideRecord, options: AsideDeleteOptions): Promise<boolean> {
  const { record, machine } = aside;
  const name = shortArchived(record);
  const now = options.now === true;
  if (now) await assertPersonDeletesNow(name, machine, options.dryRun);
  if (options.purgeBackups) await assertMayPurge(aside, now);
  if (options.dryRun) {
    outputService.print(await previewOf(aside, options), getOutputFormat());
    return false;
  }
  const machines = (await configService.getCurrent())?.resources?.machines;
  if (!machines?.[machine]) {
    throw stateMismatch(t('commands.repo.delete.asideMachineGone', { repository: name, machine }));
  }
  // One that lies aside already is asked for its first date again, and loses nothing by that.
  return (!now && !isInPlace(aside)) || (await mayGoOn(aside, options));
}

/** Whether the machine still keeps the disk. Throws when it cannot say, and when the repository lives there again. */
async function isKept(aside: AsideRecord, debug: boolean | undefined): Promise<boolean> {
  const { record, machine, datastore } = aside;
  const list = await listDeleted(machine, { debug, datastore, repository: record.repositoryGuid });
  const state = await diskStateOf(record, { machine, datastore }, list);
  const about = { repository: shortArchived(record), machine };
  if (list.lives === true || state.is === 'lives') {
    // Neither its key nor its backups are those of a deleted one.
    const command = `rdc repo undelete ${record.repositoryGuid}@${machine}`;
    throw stateMismatch(t('commands.repo.delete.asideLives', { ...about, command }));
  }
  if (state.is === 'unsure') {
    const reason = machineWords(state.reason);
    throw stateMismatch(t('commands.repo.delete.asideUnlisted', { ...about, reason }));
  }
  await recordDeletedList(machine, list, datastore);
  return state.is === 'kept';
}

/**
 * The disk of an app that has moved, and that could not be set aside then. It still lies in its old place: with --now a person
 * deletes it, and else it gets its week now, as at the end of a move.
 */
async function tryLeftAgain(
  aside: AsideRecord,
  now: boolean,
  debug: boolean | undefined
): Promise<void> {
  const { record, machine, datastore } = aside;
  const repository = shortArchived(record);
  const guid = record.repositoryGuid;
  const { live: to } = await otherPlaces(guid, machine);
  outputService.info(t('commands.repo.delete.starting', { repository, machine }));
  if (now) {
    if (!(await deleteLeft(aside, debug))) return;
  } else if (to === undefined) {
    if (!(await keepLeft(aside, debug))) return;
  } else {
    const mayBeCopy = (await kindOf(record)) !== 'original';
    const left = { guid, repoKey: repository, from: machine, to, datastore, debug, mayBeCopy };
    await keepLeftDisk(left);
  }
  printRepoResult({ repository, repositoryGuid: guid, machine, action: 'delete' });
}

/** False after a refusal, which is said. */
async function deleteLeft(aside: AsideRecord, debug: boolean | undefined): Promise<boolean> {
  const { record, machine, datastore } = aside;
  const result = await deleteAsMeant(meantBy(aside), 'repository_delete', (expect) =>
    getExecutor().execute({
      functionName: 'repository_delete',
      machineName: machine,
      ...(datastore !== undefined && { datastore }),
      // As in repo-delete-left.ts, the machine finds the network of the disk itself.
      params: { repository: record.repositoryGuid, network_id: 0, now: true, ...expect },
      debug,
    })
  );
  if (!result.success) {
    if (!renderDeleteRefusal(shortArchived(record), machine, result)) {
      renderLocalExecutionFailure(result, t('commands.repo.delete.failed'));
    }
    return false;
  }
  const kept = readKeepAnswer(result.stdout, record.repositoryGuid);
  if (kept) {
    await leftIsKept(aside, kept);
    return true;
  }
  await settleEnded(aside, false);
  outputService.success(t('commands.repo.delete.completed'));
  return true;
}

/** The app is deleted at its new home as well, so this is an ordinary delete of what is left. False after a refusal. */
async function keepLeft(aside: AsideRecord, debug: boolean | undefined): Promise<boolean> {
  const answer = await callMachine(aside, false, debug);
  if (answer === undefined) return false;
  await leftIsKept(aside, answer as DeleteKeepAnswer);
  return true;
}

/** The disk lies aside now, so its record is an ordinary one from here on. */
async function leftIsKept(aside: AsideRecord, kept: DeleteKeepAnswer): Promise<void> {
  const { record, machine: asideOn } = aside;
  const mark = { asideUntil: utcTime(earliestEnd(kept)), asideOn, asideIn: kept.datastore };
  await configService.setArchivedAside([
    { guid: record.repositoryGuid, machine: asideOn, aside: mark },
  ]);
  await settleKept(aside, kept);
}

export async function deleteArchivedAside(
  aside: AsideRecord,
  options: AsideDeleteOptions
): Promise<void> {
  if (!(await mayAsk(aside, options))) return;
  const { machine, record } = aside;
  const repository = shortArchived(record);
  const now = options.now === true;
  if (isInPlace(aside)) {
    await tryLeftAgain(aside, now, options.debug);
    return;
  }
  const print = (answer?: object) =>
    printRepoResult({
      answer,
      repository,
      repositoryGuid: record.repositoryGuid,
      machine,
      action: 'delete',
    });
  if (!(await isKept(aside, options.debug))) {
    // The mark of its backups is set since the delete, and takes effect by itself.
    if (now) await settleEnded(aside, options.purgeBackups === true);
    outputService.success(t('commands.repo.delete.asideEnded', { repository, machine }));
    print();
    return;
  }
  const answer = await callMachine(aside, now, options.debug);
  if (answer === undefined) return;
  if (now) {
    outputService.success(t('commands.repo.delete.completed'));
    // The key is still that of the app elsewhere, so nothing is said of erasing it then.
    const isLast = !hasOther(await otherPlaces(record.repositoryGuid, machine));
    await settleEnded(aside, options.purgeBackups === true);
    if (isLast) sayEraseKey(repository, record.repositoryGuid, true);
    print({
      ...answer,
      ...(isLast && { next: eraseKeyNext(repository, record.repositoryGuid, true) }),
    });
    return;
  }
  await settleKept(aside, answer as DeleteKeepAnswer);
  print({ ...answerFor(answer), next: bringBackNext(repository, machine) });
}

/** The first mark stays, so sending it again only makes up for one that the server did not get. */
async function settleKept(aside: AsideRecord, answer: DeleteKeepAnswer): Promise<void> {
  const name = shortArchived(aside.record);
  const { record, machine } = aside;
  const until = utcTime(earliestEnd(answer));
  sayKeptAside(name, machine, answer);
  await settleBackupsOf({
    repository: name,
    record,
    machine,
    purgeBackups: false,
    until,
    isInUse: false,
  });
}

/** End the week, or ask for it once more. Undefined after a refusal, which is said. */
async function callMachine(
  aside: AsideRecord,
  now: boolean,
  debug: boolean | undefined
): Promise<DeleteKeepAnswer | DeleteEndAnswer | object | undefined> {
  const { record, machine, datastore } = aside;
  const name = shortArchived(record);
  const guid = record.repositoryGuid;
  const functionName = now ? 'repository_delete_end' : 'repository_delete_keep';
  const result = await deleteAsMeant(meantBy(aside), functionName, (expect) =>
    getExecutor().execute({
      functionName,
      machineName: machine,
      ...(datastore !== undefined && { datastore }),
      params: { repository: guid, ...(now && { now }), ...expect },
      ...logForAi(),
      debug,
    })
  );
  if (!result.success) {
    if (!renderDeleteRefusal(name, machine, result)) {
      renderLocalExecutionFailure(result, t('commands.repo.delete.failed'));
    }
    return undefined;
  }
  if (now) return readNowAnswer(result.stdout) ?? {};
  const kept = readKeepAnswer(result.stdout, guid);
  if (!kept) throw await noEndOfWeek(name, machine, guid, datastore);
  return kept;
}
