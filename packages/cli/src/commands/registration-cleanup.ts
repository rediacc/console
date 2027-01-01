import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { JobDispatchedError } from '../services/jobs/command-job.js';
import { deleteCommand, exactRef } from '../services/repo/exact-ref.js';
import { compositeKey, parseRepoRef } from '../utils/config-schema.js';

/**
 * Take back the config entry that a failed restore made under `ref` (`name` or `name:tag`). The GUID says which one that is:
 * the step can run days later, and by then the name can be that of another app, whose entry has the only disk key of its data.
 * A ticket of an older rdc names no GUID. Then nothing goes, since the entry can be that of another restore, and one that was
 * restored is named with the command that takes it out.
 */
export async function removeRestoredEntry(ref: string, guid: string | undefined): Promise<void> {
  const { name, tag } = parseRepoRef(ref);
  const key = compositeKey(name, tag);
  const entry = await configService.getRepository(key);
  if (guid !== undefined) {
    if (entry?.repositoryGuid === guid) await configService.removeRepository(key);
    return;
  }
  if (entry?.restored === undefined) return;
  outputService.warn(
    t('commands.backup.restore.registrationNotSure', {
      name: key,
      guid: entry.repositoryGuid,
      command: deleteCommand(await exactRef(key), undefined, '--archive-config'),
    })
  );
}

/**
 * Drop the registration of a restore after a failure that ran no job, so the job's own rollback step never will.
 *
 * A failing cleanup must not hide the error that caused it, so it never throws; but it is not silent either: the
 * config still lists the repository, and the warning says so rather than leaving a stale entry nobody was told about.
 */
export async function dropRegistrationAfterFailure(name: string, guid: string): Promise<void> {
  try {
    await removeRestoredEntry(name, guid);
  } catch (error) {
    outputService.warn(
      t('commands.backup.restore.registrationCleanupFailed', {
        name,
        error: error instanceof Error ? error.message : String(error),
      })
    );
  }
}

/** Start the job of a restore. One that was refused never runs its rollback step, so the registration goes here. */
export async function startOrDrop<T>(
  { name, guid }: { name: string; guid: string },
  start: () => Promise<T>
): Promise<T> {
  try {
    return await start();
  } catch (error) {
    if (!(error instanceof JobDispatchedError)) await dropRegistrationAfterFailure(name, guid);
    throw error;
  }
}
