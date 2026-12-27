/**
 * One app with two disks on one machine: it lives there, and an older disk of it lies aside. That happens after a move away and
 * back again. The two have one GUID, so a delete by the name could take the one in use. Nothing goes until a person has said
 * what becomes of the older one.
 */

import { t } from '../../i18n/index.js';
import type { NextAction } from '../../types/errors.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { type CliExitError, stateMismatch } from '../../utils/cli-exit-error.js';
import { utcTime } from '../../utils/utc-time.js';
import type { DeletedEntry, DeletedListAnswer, DeleteRefusal } from './deleted-contract.js';
import { entryOf } from './deleted-week.js';
import { deleteCommand, type ExactRef, keyRef } from './exact-ref.js';

/** What a machine says of the older disk. Every time is null when it does not know it. */
export interface OlderDisk {
  earliestEnd?: string | null;
  lastWriteHere?: string | null;
  lastWriteAside?: string | null;
}

/** The entry of the older disk while the app itself lives there. `lives` comes first: how far a move is counts only without it. */
export function olderDiskOf(list: DeletedListAnswer, guid: string): DeletedEntry | undefined {
  const entry = entryOf(list, guid);
  return entry && (list.lives === true || entry.livesHere === true) ? entry : undefined;
}

const OLDER_DISK_CODES: ReadonlySet<string> = new Set(['old_disk_aside', 'old_disk_undecided']);

/** Whether an engine refuses because it has both disks. */
export const saysOlderDisk = (refusal: Pick<DeleteRefusal, 'code'> | undefined): boolean =>
  refusal !== undefined && OLDER_DISK_CODES.has(refusal.code);

/**
 * Which of the two was written last. The older one comes first when it was. The other way round proves nothing, since every start
 * writes to a disk too.
 */
export function lastWrites({ lastWriteHere, lastWriteAside }: OlderDisk): string {
  if (!lastWriteHere || !lastWriteAside) return t('services.twoDisks.writesUnknown');
  const about = { here: utcTime(lastWriteHere), aside: utcTime(lastWriteAside) };
  return Date.parse(lastWriteAside) > Date.parse(lastWriteHere)
    ? t('services.twoDisks.asideIsLater', about)
    : t('services.twoDisks.writes', about);
}

export const untilWhen = ({ earliestEnd }: OlderDisk): string =>
  earliestEnd
    ? t('services.twoDisks.until', { when: utcTime(earliestEnd) })
    : t('services.twoDisks.endless');

export const oldDiskCommand = (ref: ExactRef, machine: string): string =>
  deleteCommand(ref, machine, '--old-disk');

/** Only a person at a terminal ends the older disk, so an AI hears that and no command for it. `then`: what goes on afterwards. */
export function olderDiskNext(
  { ref, machine }: { ref: ExactRef; machine: string },
  then: { description: string; run: string }
): NextAction {
  if (isAiAsking()) {
    return {
      summary: t('services.twoDisks.nextForAi'),
      options: [
        {
          description: t('commands.repo.undelete.seeList'),
          run: `rdc repo deleted list -m ${machine}`,
        },
      ],
    };
  }
  return {
    summary: t('services.twoDisks.next'),
    options: [
      { description: t('services.twoDisks.endOlder'), run: oldDiskCommand(ref, machine) },
      then,
    ],
  };
}

/** The refusal of whatever would have to know which of the two is meant. */
export function twoDisks(
  { ref, ...about }: { repository: string; ref: ExactRef; machine: string },
  older: OlderDisk,
  then: { description: string; run: string }
): CliExitError {
  const message = t('services.twoDisks.refused', { ...about, until: untilWhen(older) });
  return stateMismatch(`${message} ${lastWrites(older)}`, {
    next: olderDiskNext({ ref, machine: about.machine }, then),
    data: {
      code: 'old_disk_aside',
      earliestEnd: older.earliestEnd ?? null,
      lastWriteHere: older.lastWriteHere ?? null,
      lastWriteAside: older.lastWriteAside ?? null,
    },
  });
}

/** The same for a delete: afterwards the app in use can be deleted as ever. */
export const twoDisksAtDelete = (
  { repository, machine }: { repository: string; machine: string },
  older: OlderDisk
): CliExitError =>
  twoDisks({ repository, ref: keyRef(repository), machine }, older, {
    description: t('services.twoDisks.thenDelete'),
    run: deleteCommand(keyRef(repository), machine),
  });
