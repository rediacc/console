/**
 * What a successful `repo delete` does to the config entry and to the repository's cloud backups,
 * split out of repo-create-delete.ts.
 */

import { t } from '../i18n/index.js';
import {
  type AccountFetchOptions,
  accountServerFetch,
} from '../services/account/account-client.js';
import { fetchWithDeleteApproval } from '../services/account/delete-approval.js';
import { settleDeletedRepoLicense } from '../services/account/license-retire.js';
import { getSubscriptionTokenState } from '../services/account/subscription-auth.js';
import { dropOpenCancel } from '../services/backup/open-mark-cancels.js';
import { configService } from '../services/config/config-resources.js';
import { carriesOtherLineage } from '../services/config/grand-tag.js';
import {
  isSameServer,
  sameCodeText,
  serverOf,
  sharesCode,
} from '../services/config/same-server.js';
import { outputService } from '../services/core/output.js';
import { deleteCommand, exactRef } from '../services/repo/exact-ref.js';
import { andForPerson } from '../utils/ai-asking.js';
import { personIsHere } from '../utils/person-here.js';
import { purgeLineageRounds } from './backup-purge.js';
import {
  purgeByIdCommand,
  purgeCommand,
  sayWhatStays,
  sayWhoStays,
} from './repo-delete-backups-left.js';
import { expectNoMoreBackups, hasBackups, warnPurgeLeft } from './repo-delete-unattended.js';

export type DeletedRepoConfig = {
  repositoryGuid: string;
  grandGuid?: string;
  pushState?: Record<string, unknown>;
};

/** Its backups lie under another repository's lineage: a fork's do, and so do those of an app that was restored with one. */
export const isFork: (repoConfig: DeletedRepoConfig) => boolean = carriesOtherLineage;

/**
 * Machines other than the one just deleted from that hold a pushed copy, as
 * recorded by `repo push` in `pushState`. A repo lives on its placement machine
 * only; the push record is the sole evidence of another holder.
 */
function otherHolders(repoConfig: DeletedRepoConfig, machineName: string): string[] {
  return Object.keys(repoConfig.pushState ?? {}).filter((m) => m !== machineName);
}

/**
 * Name the delete of each pushed copy. `repo delete` refuses the server of the repository itself, so for a second name of it the way is
 * another one: without that name in the config the command drops the record.
 */
async function sayCopiesStay(
  repository: string,
  home: string,
  holders: readonly string[]
): Promise<void> {
  const ref = await exactRef(repository);
  const config = await configService.getCurrent();
  const own = serverOf(config, home);
  const isByAddress = (machine: string): boolean => isSameServer(serverOf(config, machine), own);
  const isHere = (machine: string): boolean =>
    isByAddress(machine) || sharesCode(serverOf(config, machine), own);
  const elsewhere = holders.filter((machine) => !isHere(machine));
  if (elsewhere.length > 0) {
    const commands = elsewhere.map((machine) => deleteCommand(ref, machine)).join('; ');
    const about = { repository, machines: elsewhere.join(', ') };
    const next = t('commands.repo.delete.configRetainedElsewhereNext', { commands });
    outputService.info(
      andForPerson(t('commands.repo.delete.configRetainedElsewhere', about), next)
    );
  }
  for (const machine of holders.filter(isHere)) {
    const command = deleteCommand(ref, machine);
    const next = t('commands.repo.delete.configRetainedSecondNameNext', { machine, command });
    const about = { repository, home, machine };
    const why = isByAddress(machine) ? [] : [sameCodeText(home, machine)];
    const said = [t('commands.repo.delete.configRetainedSecondName', about), ...why].join(' ');
    outputService.info(andForPerson(said, next));
  }
}

/**
 * Settle the config entry after a successful delete and say what happened. The
 * message matches the outcome: archived (moved), dropped (a fork with no other
 * holder, its credential is the parent's so nothing is lost), or retained with
 * the true reason (pushed copies elsewhere, or a grand repo whose credential
 * backups restore with).
 */
export async function settleConfigEntry(
  name: string,
  machineName: string,
  repoConfig: DeletedRepoConfig,
  archiveConfig: boolean
): Promise<void> {
  // A fork with no other holder is archived like --archive-config rather than removed: the name is free for a re-fork, and the archived record keeps the repository GUID that a restore of the fork's backups needs.
  const holders = otherHolders(repoConfig, machineName);
  if (archiveConfig || (holders.length === 0 && isFork(repoConfig))) {
    await configService.archiveRepository(name);
    outputService.info(t('commands.repo.delete.archived', { repository: name }));
    outputService.info(t('commands.repo.delete.restoreHint', { guid: repoConfig.repositoryGuid }));
    return;
  }
  if (holders.length > 0) {
    await sayCopiesStay(name, machineName, holders);
    return;
  }
  outputService.info(t('commands.repo.delete.configRetained', { repository: name }));
  outputService.info(t('commands.repo.delete.archiveHint', { repository: name }));
}

/**
 * What `repo delete` does to the repository's cloud backups (plan F8).
 *
 * Default: the lineage is marked orphaned on the server, which keeps its newest snapshots for the
 * orphan window and then expires them. While the machine still keeps the disk (`keptUntil`), the mark
 * takes effect only after that, by itself. Sent again, the first mark stays; without `keptUntil` it
 * counts from now. `--purge-backups` deletes them now. A fork shares its
 * parent's lineage, and so does an app that an older rdc restored: a delete leaves the lineage
 * alone, a purge is refused before anything is deleted, and it is said what stays.
 *
 * Both take the passkey of a person. Without one at a terminal neither is sent, and nobody is waited for; without the passkey the
 * backups stay, which is said and does not fail the delete. The account server then only stops expecting new ones.
 */
export async function settleCloudBackups(
  name: string,
  repoConfig: DeletedRepoConfig,
  purgeBackups: boolean,
  keptUntil?: string
): Promise<void> {
  if (isFork(repoConfig)) {
    await sayWhatStays(name, repoConfig);
    return;
  }
  const lineage = repoConfig.grandGuid ?? repoConfig.repositoryGuid;
  const path = `/account/api/v1/backups/lineages/${encodeURIComponent(lineage)}`;
  // Before an open cancel is dropped: with no new mark, an earlier one still has to be taken back.
  if (!personIsHere()) {
    await leaveBackups(name, lineage, purgeBackups, keptUntil);
    return;
  }
  // Deleted again, the mark is right again: an open request to take it back must not be sent any more.
  await dropOpenCancel(lineage);
  if (purgeBackups) await purgeNow(name, lineage, keptUntil);
  else await markOrphaned(name, lineage, `${path}/orphan`, keptUntil);
}

/** The command that deletes the backups later. An app whose disk is kept leaves the config, so its id is named. */
const laterCommand = async (lineage: string, keptUntil: string | undefined): Promise<string> =>
  keptUntil === undefined ? (await purgeCommand(lineage)).command : purgeByIdCommand(lineage);

/** Delete the backups of the lineage, and say what went or when it goes. */
async function purgeNow(
  name: string,
  lineage: string,
  keptUntil: string | undefined
): Promise<void> {
  const { formatSizeBytes } = await import('@rediacc/shared/renet-contract');
  const purged = await purgeLineageRounds(name, lineage, formatSizeBytes).catch(async (error) => {
    if (await isNotApproved(error, name, lineage, keptUntil)) return undefined;
    throw error;
  });
  if (!purged) return;
  if (purged.delayed) {
    // The repository is gone from the config once this delete settles, so the cancel names the lineage.
    outputService.warn(
      t('commands.backup.purge.delayed', {
        name,
        when: purged.purgeAfter?.replace('T', ' ').slice(0, 16) ?? '-',
        cancel: `${purgeByIdCommand(lineage)} --cancel`,
      })
    );
    return;
  }
  outputService.info(
    t('commands.repo.delete.backupsPurged', {
      repository: name,
      count: purged.deletedSnapshots,
      bytes: formatSizeBytes(purged.freedBytes),
    })
  );
}

/** Nobody is here to approve, so nothing is sent that lets the backups expire. They stay, and no new one is expected. */
async function leaveBackups(
  name: string,
  lineage: string,
  purgeBackups: boolean,
  keptUntil: string | undefined
): Promise<void> {
  // The lineage of an app that is no fork is its own id.
  await expectNoMoreBackups(name, lineage);
  if (!(await hasBackups(lineage))) return;
  if (purgeBackups) {
    warnPurgeLeft(name, lineage);
    return;
  }
  const command = await laterCommand(lineage, keptUntil);
  outputService.warn(t('commands.repo.delete.backupsNeedPerson', { repository: name, command }));
}

/** Whether the error is a person who did not approve. That is said then, and no new backup is expected all the same. */
async function isNotApproved(
  error: unknown,
  name: string,
  lineage: string,
  keptUntil: string | undefined
): Promise<boolean> {
  const { TapRefusedError } = await import('../services/approval/tap.js');
  if (!(error instanceof TapRefusedError)) return false;
  const command = await laterCommand(lineage, keptUntil);
  const reason = error.message.replace(/\.$/, '');
  outputService.warn(
    t('commands.repo.delete.backupsNotApproved', { repository: name, reason, command })
  );
  await expectNoMoreBackups(name, lineage);
  return true;
}

interface LineageMark {
  /** When the mark takes effect. */
  orphanedAt: string;
  orphanExpiresAt: string;
}

/** A person is asked once at most, also where the mark is sent twice. */
function askingOnce(): (path: string, request: AccountFetchOptions) => Promise<LineageMark> {
  let isAsked = false;
  const onAsk = () => {
    isAsked = true;
  };
  return (path, request) =>
    isAsked ? accountServerFetch(path, request) : fetchWithDeleteApproval(path, request, onAsk);
}

/**
 * Send the mark. An account server from before `keptUntil` ignores it and marks at once, which thins the backups while the
 * app can still come back. So the answer is checked, and a mark that comes too early is taken back; undefined then, and said.
 */
async function sendMark(
  name: string,
  path: string,
  keptUntil: string | undefined
): Promise<LineageMark | undefined> {
  if (keptUntil === undefined) return await fetchWithDeleteApproval(path, { method: 'POST' });
  const send = askingOnce();
  // Twice: a mark of an earlier delete stays when it is sent again, and is too early when the end has moved since.
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const mark = await send(path, { method: 'POST', body: { keptUntil } });
    if (Date.parse(mark.orphanedAt) >= Date.parse(keptUntil)) return mark;
    try {
      await accountServerFetch(`${path}/cancel`, { method: 'POST' });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      outputService.warn(
        t('commands.repo.delete.backupsMarkedTooEarly', { repository: name, reason })
      );
      return undefined;
    }
  }
  outputService.warn(t('commands.repo.delete.backupsNotMarked', { repository: name }));
  return undefined;
}

/** Tell the account server that the backups of `lineage` lost their app, now or once the machine lets the disk go. */
async function markOrphaned(
  name: string,
  lineage: string,
  path: string,
  keptUntil: string | undefined
): Promise<void> {
  // No account token means no cloud backups were ever possible from this config: nothing to orphan, nothing to say.
  if (getSubscriptionTokenState().kind !== 'ready') return;
  try {
    const orphan = await sendMark(name, path, keptUntil);
    if (orphan === undefined) return;
    const expires = orphan.orphanExpiresAt.slice(0, 10);
    const command = await laterCommand(lineage, keptUntil);
    outputService.info(
      keptUntil === undefined
        ? t('commands.repo.delete.backupsOrphaned', { repository: name, expires, command })
        : t('commands.repo.delete.backupsOrphanedLater', {
            repository: name,
            from: orphan.orphanedAt.slice(0, 10),
            expires,
            command,
          })
    );
    await sayWhoStays(name, lineage);
  } catch (error) {
    // It has no cloud backups.
    if ((error as { status?: unknown } | null)?.status === 404) return;
    if (await isNotApproved(error, name, lineage, keptUntil)) return;
    outputService.warn(
      t('commands.repo.delete.backupsOrphanFailed', {
        repository: name,
        reason: error instanceof Error ? error.message : String(error),
      })
    );
  }
}

/**
 * Tell the account server the deleted repository's license is retired, so its license summary stops
 * counting it. Best effort: a failure warns and never fails the delete (settleDeletedRepoLicense).
 */
export function settleRepoLicense(name: string, repoConfig: DeletedRepoConfig): Promise<void> {
  return settleDeletedRepoLicense(name, repoConfig.repositoryGuid);
}
