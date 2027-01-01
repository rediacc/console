/**
 * `repo delete <name>@<machine> --old-disk`: end the older disk of an app that lives on the same machine.
 *
 * The app in use stays as it is, with its entry, its key, its license and its backups. Only a person at a terminal can do this,
 * since the older disk can have data that the one in use lacks.
 */

import { t } from '../i18n/index.js';
import { parseRef } from '../services/addressing/ref-parser.js';
import { configService } from '../services/config/config-resources.js';
import { liveNamed } from '../services/config/live-by-name.js';
import { outputService } from '../services/core/output.js';
import { callFailed } from '../services/executor/busy.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import type { DeletedEntry } from '../services/repo/deleted-contract.js';
import { listDeleted, objectsIn, sameGuid } from '../services/repo/deleted-week.js';
import { machineOf } from '../services/repo/machine-of.js';
import { lastWrites, olderDiskOf, untilWhen } from '../services/repo/two-disks.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { stateMismatch } from '../utils/cli-exit-error.js';
import { getOutputFormat, ValidationError } from '../utils/errors.js';
import { personOnly } from '../utils/person-only.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { renderDeleteRefusal } from './repo-delete-week.js';
import { printRepoResult } from './repo-job-outcome.js';

interface OldDiskOptions {
  debug?: boolean;
  dryRun?: boolean;
}

interface Meant {
  repository: string;
  machine: string;
  guid: string;
  /** The mount where the config has the app; undefined for the default one, and on another machine than its home. */
  datastore?: string;
}

async function meantBy(ref: string): Promise<Meant> {
  const { name, tag, place } = parseRef(ref);
  const key = tag ? `${name}:${tag}` : name;
  const live = await liveNamed(key);
  const home = await machineOf(live?.placement);
  const machine = place ?? home;
  if (!live || machine === undefined) {
    throw new ValidationError(t('commands.repo.delete.oldDisk.notInConfig', { repository: ref }));
  }
  const repository = (await configService.getRepositoryKey(key)) ?? key;
  const datastore = machine === home ? await recordedDatastoreMount(repository) : undefined;
  return { repository, machine, guid: live.repositoryGuid, datastore };
}

/** The older disk by the word of the machine, or undefined when it has none. */
async function find(
  { repository, machine, guid, datastore }: Meant,
  debug: boolean | undefined
): Promise<DeletedEntry | undefined> {
  const about = { repository, machine };
  const list = await listDeleted(machine, { repository: guid, datastore, debug });
  const older = olderDiskOf(list, guid);
  if (older) return older;
  // Without the app beside it, the disk that lies aside is the app.
  if (list.deleted.some((entry) => sameGuid(entry.guid, guid))) {
    throw stateMismatch(t('commands.repo.delete.oldDisk.isTheOnlyOne', about), {
      next: {
        summary: t('commands.repo.undelete.notFoundNext'),
        options: [
          { description: t('commands.repo.undelete.seeList'), run: 'rdc repo deleted list' },
        ],
      },
    });
  }
  if (list.error !== null) {
    throw stateMismatch(
      t('commands.repo.delete.oldDisk.unknown', { ...about, reason: list.error })
    );
  }
  return undefined;
}

export async function deleteOldDisk(ref: string, options: OldDiskOptions): Promise<void> {
  if (isAiAsking()) {
    throw personOnly(t('commands.repo.delete.oldDisk.agentRefused'), {
      details: ['AGENT_BLOCKED'],
    });
  }
  const meant = await meantBy(ref);
  const { repository, machine, guid } = meant;
  const about = { repository, machine };
  const older = await find(meant, options.debug);
  if (!older) {
    outputService.success(t('commands.repo.delete.oldDisk.none', about));
    const format = getOutputFormat();
    if (format !== 'table') {
      outputService.print({ ...about, guid, oldDisk: false, changed: false }, format);
    }
    return;
  }
  const { earliestEnd, lastWriteHere, lastWriteAside, datastore } = older;
  if (options.dryRun) {
    const facts = { earliestEnd, lastWriteHere, lastWriteAside };
    outputService.print(
      { dryRun: true, ...about, guid, oldDisk: true, ...facts },
      getOutputFormat()
    );
    return;
  }
  const { askInPerson } = await import('../utils/prompt.js');
  const question = t('commands.repo.delete.oldDisk.confirm', { ...about, until: untilWhen(older) });
  if (!(await askInPerson(`${lastWrites(older)} ${question}`))) {
    outputService.info(t('status.cancelled'));
    return;
  }
  await endOlder({ ...meant, datastore }, options.debug);
}

async function endOlder(
  { repository, machine, guid, datastore }: Meant,
  debug: boolean | undefined
): Promise<void> {
  const about = { repository, machine };
  const result = await getExecutor().execute({
    // It ends a disk that lies aside, and never one in use.
    functionName: 'repository_delete_end',
    machineName: machine,
    ...(datastore !== undefined && { datastore }),
    // `by`: a person has just answered at this terminal.
    params: { repository: guid, now: true, by: 'person' },
    captureOutput: true,
    debug,
  });
  if (!result.success) {
    if (renderDeleteRefusal(repository, machine, result)) return;
    throw callFailed(result, result.error ?? t('commands.repo.delete.failed'));
  }
  const answer = objectsIn(result.stdout).find((o) => o.now === true && sameGuid(o.guid, guid));
  if (!answer) throw stateMismatch(t('commands.repo.delete.oldDisk.noAnswer', about));
  // Its record keeps the key, which is that of the app in use as well.
  await configService.setArchivedAside([{ guid, machine }]);
  outputService.success(t('commands.repo.delete.oldDisk.done', about));
  printRepoResult({ answer, repository, repositoryGuid: guid, machine, action: 'delete' });
}
