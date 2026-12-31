/**
 * What `repo migrate` finds out and asks before a byte is copied: whether both machines know this move, how far an earlier run has
 * come, an old disk of the app that one of them still keeps, and the forks that move along.
 */

import { t } from '../i18n/index.js';
import { shortName } from '../services/config/short-name.js';
import { outputService } from '../services/core/output.js';
import type { DeletedEntry } from '../services/repo/deleted-contract.js';
import { nowCommand } from '../services/repo/deleted-refusal.js';
import { earliestEnd, entryOf } from '../services/repo/deleted-week.js';
import { deleteCommand, exactRef } from '../services/repo/exact-ref.js';
import { machineWords } from '../services/repo/machine-words.js';
import { askSource, listForMove, type Moving, type SourceSays } from '../services/repo/move.js';
import { olderDiskOf, twoDisks } from '../services/repo/two-disks.js';
import { askUnfinished, type Unfinished } from '../services/repo/unfinished-move.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { type CliExitError, stateMismatch } from '../utils/cli-exit-error.js';
import { utcTime } from '../utils/utc-time.js';
import { movedElsewhere, oldDiskHere, writtenAfterwards } from './repo-migrate-said.js';

/** Two ways on from an old disk at the target: take that one back, or give it up and move again. */
async function oldDiskThere(
  repoKey: string,
  from: string,
  to: string,
  until: string | null
): Promise<CliExitError> {
  const name = shortName(repoKey);
  const ref = await exactRef(repoKey);
  const when = until ?? t('commands.repo.admin.archive.purge.noEnd');
  const takeBack = [
    {
      description: t('commands.repo.migrate.oldThereDelete', { from }),
      run: deleteCommand(ref, from),
    },
    {
      description: t('commands.repo.migrate.oldThereUndelete', { to }),
      run: `rdc repo undelete ${name}@${to}`,
    },
  ];
  const giveUp = isAiAsking()
    ? []
    : [{ description: t('commands.repo.migrate.oldThereEnd', { to }), run: nowCommand(ref, to) }];
  return stateMismatch(t('commands.repo.migrate.oldThere', { name, to, when }), {
    next: { summary: t('commands.repo.migrate.oldThereNext'), options: [...takeBack, ...giveUp] },
  });
}

/**
 * The disk that the app has left behind on `to` when it moved from there to `from`. The way back stands beside it: that disk is only
 * read, and keeps its own end. An older move left no note, and then the machine it went to decides.
 *
 * Only a renet that knows an app with two disks says `livesHere`, true or false. An older one would take the app and then refuse
 * every delete and every further move of it until the older disk has ended.
 */
const leftByMoveTo = (from: string, { move, movedTo, livesHere }: DeletedEntry): boolean =>
  livesHere !== undefined &&
  (move ? move.step === 'started' && move.to === from : movedTo === from);

/** Refuse a move to a machine that keeps a disk of the same app deleted there, or whose renet does not know this move. */
async function assertRoomThere({ guid, name, from, to, debug }: Moving): Promise<void> {
  const list = await listForMove(to, { guid, debug });
  if (olderDiskOf(list, guid)) {
    throw stateMismatch(t('commands.repo.migrate.bothThere', { name: shortName(name), to }), {
      next: {
        summary: t('commands.repo.undelete.notFoundNext'),
        options: [
          {
            description: t('commands.repo.undelete.seeList'),
            run: `rdc repo deleted list -m ${to}`,
          },
        ],
      },
    });
  }
  const entry = entryOf(list, guid);
  if (entry && leftByMoveTo(from, entry)) return;
  if (entry) {
    const { until } = entry;
    throw await oldDiskThere(
      name,
      from,
      to,
      until && utcTime(earliestEnd({ until, earliestEnd: entry.earliestEnd ?? until }))
    );
  }
  if (list.error !== null) {
    outputService.warn(t('commands.repo.migrate.oldThereUnknown', { name: shortName(name), to }));
  }
}

/** The reason why the move of `member` cannot go on, or undefined. */
async function stopOf(member: Moving, says: SourceSays): Promise<CliExitError | undefined> {
  const { name, from, to } = member;
  const unknown = (reason: string) =>
    stateMismatch(t('commands.repo.migrate.sourceUnknown', { name, from, to, reason }));
  switch (says.is) {
    case 'here':
      return undefined;
    case 'both':
      return twoDisks({ repository: name, ref: await exactRef(name), machine: from }, says.entry, {
        description: t('commands.repo.migrate.next.again'),
        run: `rdc repo migrate ${name.split(':')[0]} --to ${to}`,
      });
    case 'deleted':
      return await oldDiskHere(member, says.entry);
    case 'gone':
      return unknown(t('commands.repo.migrate.sourceGone'));
    case 'unknown':
      return unknown(machineWords(says.reason));
    default:
      if (says.is === 'written') return writtenAfterwards(member, says.entry.problemText);
      return says.move.to === to ? undefined : movedElsewhere(member, says.move);
  }
}

/**
 * How far the move of each member is, by the source. Every reason to stop is found here, before anything is copied or stopped:
 * the members move one by one, so a later one must not be the first to say no.
 */
export async function howFar(members: readonly Moving[]): Promise<SourceSays[]> {
  const said: SourceSays[] = [];
  for (const member of members) {
    const says = await askSource(member);
    const stop = await stopOf(member, says);
    if (stop) throw stop;
    if (says.is === 'here') await assertRoomThere(member);
    said.push(says);
  }
  return said;
}

/** Where the family of an unfinished move to `to` came from. A machine that does not answer is named when none knows of a move. */
export async function findUnfinished(
  members: readonly { guid: string }[],
  { name, to }: { name: string; to: string }
): Promise<Unfinished | undefined> {
  const guids = members.map(({ guid }) => guid);
  const { unfinished, silent } = await askUnfinished(guids, to);
  if (!unfinished && silent.length > 0) {
    const machinesSilent = silent.join(', ');
    outputService.warn(t('commands.repo.migrate.unfinishedUnknown', { name, machinesSilent }));
  }
  return unfinished;
}

/** Name the forks that move along and what that means. False when the answer is no. */
export async function mayMoveForks(
  forks: readonly Moving[],
  { name, from, to, yes }: { name: string; from: string; to: string; yes?: boolean }
): Promise<boolean> {
  if (forks.length === 0) return true;
  const names = forks.map((fork) => fork.name).join(', ');
  const about = { name, from, to, forks: names, count: forks.length };
  if (yes) {
    outputService.warn(t('commands.repo.migrate.forksMove', about));
    return true;
  }
  const { askConfirm } = await import('../utils/prompt.js');
  const question = `${t('commands.repo.migrate.forksMove', about)} ${t('commands.repo.migrate.forksConfirm')}`;
  if (await askConfirm(question)) return true;
  outputService.info(t('status.cancelled'));
  return false;
}
