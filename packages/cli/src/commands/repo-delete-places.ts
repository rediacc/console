/**
 * The other places that have a disk of the same GUID, after a move: where the app lives, and which machines keep an old one.
 * While there is one, the key, the license and the cloud backups belong to it as well.
 *
 * One rule for the backups, whichever of the disks is deleted:
 *   - `--purge-backups` is refused while another place has a disk.
 *   - The mark waits for the last of the disks. While one of them has no end, no mark is sent: the delete of that disk sends it.
 */

import { leafPointer } from '@rediacc/shared/config-crypto';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { currentRequestConfig, currentRequestContext } from '../services/core/request-context.js';
import { machineOf } from '../services/repo/machine-of.js';
import { purgeIsForPerson } from '../services/repo/purge-for-person.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { type CliExitError, stateMismatch } from '../utils/cli-exit-error.js';
import { isOpsVmMachine } from '../utils/ops-vm.js';
import { personIsHere } from '../utils/person-here.js';
import { type DeletedRepoConfig, isFork, settleCloudBackups } from './repo-delete-settle.js';
import { expectNoMoreBackups } from './repo-delete-unattended.js';

/** An old disk that a machine keeps. `until` is absent while nothing ends it by itself. */
interface KeptPlace {
  machine: string;
  until?: string;
}

interface OtherPlaces {
  /** Where the config has the app, or `-` when its datastore is attached nowhere. */
  live?: string;
  kept: KeptPlace[];
}

export async function otherPlaces(guid: string, machine: string): Promise<OtherPlaces> {
  const isSame = (r: { repositoryGuid: string }) =>
    r.repositoryGuid.toLowerCase() === guid.toLowerCase();
  const live = (await configService.listRepositories()).find((r) => isSame(r.config))?.config;
  const home = live && ((await machineOf(live.placement)) ?? '-');
  const kept = (await configService.listArchivedRepositories())
    .filter(isSame)
    .flatMap(({ asideOn, asideUntil, asideLeft }): KeptPlace[] => {
      if (asideOn === undefined || asideOn === machine) return [];
      // One that could not be set aside still lies in its old place, whatever time its record has.
      const isDated = asideLeft === undefined && !Number.isNaN(Date.parse(asideUntil ?? ''));
      return [{ machine: asideOn, ...(isDated && { until: asideUntil }) }];
    });
  return { ...(home !== undefined && home !== machine && { live: home }), kept };
}

export const hasOther = ({ live, kept }: OtherPlaces): boolean =>
  live !== undefined || kept.length > 0;

/** Whether this run holds the archive, which alone says what machines still keep. A served run can hold a part of the config. */
async function isArchiveHeld(): Promise<boolean> {
  const config = currentRequestConfig()?.config;
  if (!config) return true;
  const { sliceRecorderOf } = await import('../services/serve/sliced-config.js');
  const slice = sliceRecorderOf(config);
  return slice === undefined || slice.pointers.has(leafPointer('deletedRepositories'));
}

/**
 * Refuse `--purge-backups` for an AI, for a run that cannot see what machines still keep, and for the app in use while a
 * machine keeps an old disk of it.
 */
export async function assertPurgeHitsNoOther(
  repository: string,
  machine: string,
  guid: string
): Promise<void> {
  // On a test VM of the ops fleet an agent at the terminal may, as with a delete at once.
  const isTest = currentRequestContext() === undefined && (await isOpsVmMachine(machine));
  if (isAiAsking() && !isTest) {
    throw purgeIsForPerson(repository);
  }
  if (!(await isArchiveHeld())) {
    throw stateMismatch(t('commands.repo.delete.purgeNotKnown', { repository }));
  }
  const { kept } = await otherPlaces(guid, machine);
  if (kept.length === 0) return;
  const places = kept.map((one) => one.machine).join(', ');
  throw purgeRefused(repository, machine, places);
}

function purgeRefused(repository: string, machine: string, places: string): CliExitError {
  return stateMismatch(
    t('commands.repo.delete.purgeKeptElsewhere', { repository, machine, places }),
    {
      next: {
        summary: t('commands.repo.delete.purgeKeptElsewhereNext'),
        options: [
          { description: t('commands.repo.undelete.seeList'), run: 'rdc repo deleted list' },
        ],
      },
    }
  );
}

interface EndedDisk {
  repository: string;
  record: DeletedRepoConfig;
  machine: string;
  purgeBackups: boolean;
  /** When this disk is gone, while the machine still keeps it. */
  until?: string;
  /** It is the app in use, so its own entry in the config is no other place. */
  isInUse: boolean;
}

/** Purge or mark the cloud backups after a delete, by the rule above. */
export async function settleBackupsOf(ended: EndedDisk): Promise<void> {
  const { repository, record, machine, purgeBackups, until, isInUse } = ended;
  const { live, kept } = await otherPlaces(record.repositoryGuid, machine);
  const endless = kept.filter((one) => one.until === undefined).map((one) => one.machine);
  const staying = live === undefined || isInUse ? endless : [live, ...endless];
  // The backups of a fork are its parent's, and nothing happens to them.
  if (isFork(record)) {
    await settleCloudBackups(repository, record, purgeBackups, until);
    if (staying.length === 0 && !personIsHere()) {
      await expectNoMoreBackups(repository, record.repositoryGuid);
    }
    return;
  }
  if (staying.length > 0) {
    const places = staying.join(', ');
    outputService.info(t('commands.repo.delete.backupsBelongElsewhere', { repository, places }));
    return;
  }
  // The step of a delete can run days later, when a machine keeps a disk that nobody knew of before.
  const mayPurge = purgeBackups && kept.length === 0;
  await settleCloudBackups(repository, record, mayPurge, lastEnd(until, kept));
}

/** The last of the ends that is still to come. */
function lastEnd(own: string | undefined, kept: readonly KeptPlace[]): string | undefined {
  const others = kept.flatMap(({ until }) =>
    until !== undefined && Date.parse(until) > Date.now() ? [until] : []
  );
  return [...(own === undefined ? [] : [own]), ...others]
    .sort((a, b) => Date.parse(a) - Date.parse(b))
    .at(-1);
}
