/**
 * A restored app is a root of its own: its backups lie under its own GUID and share nothing with those of the app it
 * came from. Two things follow. Its licence has to name it before it is backed up for the first time, and that first
 * backup uploads the whole image again, which is said before the restore starts and once more when it is done.
 */

import { t } from '../i18n/index.js';
import { accountServerFetch } from '../services/account/account-client.js';
import { getSubscriptionTokenState } from '../services/account/subscription-auth.js';
import { outputService } from '../services/core/output.js';
import { bindStepHandler } from '../services/jobs/steps.js';
import type { BackupManifestEntry, BackupUsageResponse } from './backup-storage.js';
import { executeRepoLicenseRefresh } from './subscription-repo-refresh.js';

/** What the first backup will upload at most, and what the quota has left for it. */
export interface FirstBackup {
  name: string;
  bytes: number;
  freeBytes: number;
}

async function sayFirstBackup({ name, bytes, freeBytes }: FirstBackup): Promise<void> {
  const { formatSizeBytes } = await import('@rediacc/shared/renet-contract');
  const vars = {
    name,
    bytes: formatSizeBytes(bytes),
    free: formatSizeBytes(Math.max(0, freeBytes)),
  };
  if (bytes <= freeBytes) {
    outputService.info(t('commands.backup.restore.firstBackupFits', vars));
  } else {
    outputService.warn(t('commands.backup.restore.firstBackupTooLarge', vars));
  }
}

/**
 * Read the size and say it. The snapshot's chunks are a part of what its lineage stores, and never more than the image,
 * so the smaller of the two bounds the upload. A size that cannot be read stops no restore.
 */
export async function announceFirstBackup(
  name: string,
  lineage: string,
  snapshotId: string,
  /** The store it is restored from; absent for the home store. */
  store?: string
): Promise<FirstBackup | undefined> {
  if (getSubscriptionTokenState().kind !== 'ready') return undefined;
  const query = new URLSearchParams({ lineage, anchorSnapshotId: snapshotId, includeDeleted: '1' });
  if (store !== undefined) query.set('storeId', store);
  try {
    const [usage, snapshot] = await Promise.all([
      accountServerFetch<BackupUsageResponse>('/account/api/v1/backups/usage'),
      accountServerFetch<BackupManifestEntry>(
        `/account/api/v1/backups/snapshots/resolve?${query.toString()}`
      ),
    ]);
    const stored = usage.lineages.find((l) => l.lineageGuid === lineage)?.liveBytes;
    const first = {
      name,
      bytes: Math.min(snapshot.totalBytes, stored ?? snapshot.totalBytes),
      freeBytes: usage.quotaBytes - usage.usedBytes,
    };
    await sayFirstBackup(first);
    return first;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    outputService.warn(t('commands.backup.restore.firstBackupUnknown', { name, reason }));
    return undefined;
  }
}

bindStepHandler('sayFirstBackup', ({ params }) =>
  sayFirstBackup({
    name: String(params.name),
    bytes: Number(params.bytes),
    freeBytes: Number(params.freeBytes),
  })
);

/**
 * Issue the licence again, now that the restore no longer needs the source's lineage to read. Before the schedules and
 * the first start, so nothing is backed up under the old one. A failure is a warning: the account takes the change later
 * too, and only the snapshots made until then lie with those of the source.
 */
bindStepHandler('ownRestoredLicence', async ({ params }) => {
  // A free licence has no hosted backups, so there is no lineage to change.
  if (getSubscriptionTokenState().kind !== 'ready') return;
  const name = String(params.repo);
  try {
    await executeRepoLicenseRefresh(name);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    outputService.warn(t('commands.backup.restore.ownLicenceFailed', { name, reason }));
  }
});
