import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { compositeKey, parseRepoRef } from '../utils/config-schema.js';

/**
 * Take back the config entry that a failed restore made under `ref` (`name` or `name:tag`). The GUID says which one that is:
 * the step can run days later, and by then the name can be that of another app, whose entry has the only disk key of its data.
 * A ticket of an older rdc names no GUID. Then only an entry that says itself that it was restored goes.
 */
export async function removeRestoredEntry(ref: string, guid: string | undefined): Promise<void> {
  const { name, tag } = parseRepoRef(ref);
  const key = compositeKey(name, tag);
  const entry = await configService.getRepository(key);
  const isIt = guid === undefined ? entry?.restored !== undefined : entry?.repositoryGuid === guid;
  if (isIt) await configService.removeRepository(key);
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
