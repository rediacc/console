/**
 * A delete of an app with nobody there to approve what becomes of its cloud backups. They stay as they are, and the account
 * server is told that no new one is expected, so it does not report the deleted app as overdue. That deletes nothing and
 * takes no passkey. Where the delete was to take the backups along, the command ends with the exit code for a part that is left.
 */

import { t } from '../i18n/index.js';
import { accountServerFetch } from '../services/account/account-client.js';
import { getSubscriptionTokenState } from '../services/account/subscription-auth.js';
import { shortName } from '../services/config/short-name.js';
import { outputService } from '../services/core/output.js';
import { personIsHere } from '../utils/person-here.js';
import type { BackupManifestsResponse } from './backup-storage.js';
import { purgeByIdCommand } from './repo-delete-backups-left.js';

/** Whether the lineage has backups. Where that cannot be read, it is taken to have some. */
export async function hasBackups(lineage: string): Promise<boolean> {
  if (getSubscriptionTokenState().kind !== 'ready') return false;
  try {
    const { total, manifests } = await accountServerFetch<BackupManifestsResponse>(
      `/account/api/v1/backups/manifests?lineage=${encodeURIComponent(lineage)}&limit=1`
    );
    return (total ?? manifests.length) > 0;
  } catch {
    return true;
  }
}

/** No new backup of the deleted repository is expected. Its lineage is not named: other apps can store there. */
export async function expectNoMoreBackups(name: string, repositoryGuid: string): Promise<void> {
  if (getSubscriptionTokenState().kind !== 'ready') return;
  try {
    await accountServerFetch('/account/api/v1/backups/expectations', {
      method: 'POST',
      body: { deletedRepository: repositoryGuid },
    });
  } catch (error) {
    // It never had a backup, so none is missed.
    if ((error as { code?: unknown } | null)?.code === 'BACKUP_EXPECTATION_UNKNOWN') return;
    const reason = error instanceof Error ? error.message : String(error);
    outputService.warn(
      t('commands.repo.delete.backupsStillExpected', { repository: shortName(name), reason })
    );
  }
}

const whatStays = (name: string, lineage: string): string =>
  t('commands.repo.delete.backupsPurgeLeft', {
    repository: shortName(name),
    command: purgeByIdCommand(lineage),
  });

/** What `--purge-backups` did not do, for the settlement of the delete, which can run in a later command. */
export const warnPurgeLeft = (name: string, lineage: string): void =>
  outputService.warn(whatStays(name, lineage));

/** At the end of a delete with `--purge-backups`, once all of it is settled: the exit code says that the backups are left. */
export async function endWherePurgeIsLeft(
  name: string,
  { repositoryGuid, grandGuid }: { repositoryGuid: string; grandGuid?: string }
): Promise<void> {
  const lineage = grandGuid ?? repositoryGuid;
  if (personIsHere() || !(await hasBackups(lineage))) return;
  outputService.partLeft(whatStays(name, lineage), {
    summary: t('commands.repo.delete.backupsPurgeLeftNext'),
    options: [
      {
        description: t('commands.repo.delete.backupsPurgeLeftRun'),
        run: purgeByIdCommand(lineage),
      },
    ],
  });
}
