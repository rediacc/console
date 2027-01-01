/**
 * The copy of a repository that `repo push` left on another machine: which one a ref means, what that machine says of its disk, and
 * what the config says of it.
 */

import { t } from '../../i18n/index.js';
import type { RepositoryConfig } from '../../types/index.js';
import { andForPerson } from '../../utils/ai-asking.js';
import { type CliExitError, stateMismatch } from '../../utils/cli-exit-error.js';
import { parseRef } from '../addressing/ref-parser.js';
import { configService } from '../config/config-resources.js';
import { noteBasesOf } from '../config/left-push-bases.js';
import { liveNamed } from '../config/live-by-name.js';
import { fullName } from '../config/short-name.js';
import type { DeletedEntry } from './deleted-contract.js';
import { entryOf, listDeleted, sameGuid } from './deleted-week.js';
import { downCommand, exactRef } from './exact-ref.js';
import { configMachines, namedMountsOn } from './kept-disks.js';
import { machineOf } from './machine-of.js';
import { machineWords } from './machine-words.js';
import { probeRepoRow } from './repo-mount-check.js';
import { isMoveOpen } from './unfinished-move.js';

export interface PushedCopy {
  /** The key of the entry in the config. */
  key: string;
  record: RepositoryConfig;
  /** Where the config has the repository itself. */
  home: string;
  /** Where the copy is. */
  machine: string;
}

/** What the machine says of the disk of a copy. */
export type CopyDisk =
  /** `datastore`: the mount where it lies; undefined for the default one. */
  { is: 'there'; datastore?: string } | { is: 'aside'; entry: DeletedEntry } | { is: 'gone' };

/** The machines that have a pushed copy by the config. */
export const pushedTo = (record: { pushState?: object }): string[] =>
  Object.keys(record.pushState ?? {});

/** The pushed copy that `<name>@<machine>` means. Undefined for the repository itself, and for a machine without a push record. */
export async function findPushedCopy(ref: string): Promise<PushedCopy | undefined> {
  const { name, tag, place: machine } = parseRef(ref);
  if (machine === undefined || !(await configService.getCurrent())) return undefined;
  const key = tag ? `${name}:${tag}` : name;
  const record = await liveNamed(key);
  const home = await machineOf(record?.placement);
  if (!record || home === undefined || home === machine) return undefined;
  if (!pushedTo(record).includes(machine)) return undefined;
  return { key: fullName(key), record, home, machine };
}

const unknown = ({ key, machine }: PushedCopy, reason: string): CliExitError =>
  stateMismatch(t('commands.repo.delete.pushed.unknown', { repository: key, machine, reason }));

const reasonOf = (error: unknown): string =>
  machineWords(error instanceof Error ? error.message : String(error));

/** Refuse a copy that is in use, and one of which the machine does not say clearly that it is not. */
async function assertClosed(copy: PushedCopy, row: Record<string, unknown>): Promise<void> {
  const { key: repository, machine } = copy;
  const isOpen =
    row.mounted === true ||
    row.docker_running === true ||
    row.containers_running === true ||
    Number(row.container_count) > 0;
  if (isOpen) {
    const command = downCommand(await exactRef(repository), machine, '--unmount');
    throw stateMismatch(
      andForPerson(
        t('commands.repo.delete.pushed.inUse', { repository, machine }),
        t('commands.repo.delete.pushed.inUseNext', { command })
      )
    );
  }
  // With a `look_error` the machine could not read it whole, and what it says of its containers is no answer.
  if (row.look_error || row.mounted !== false || row.docker_running !== false) {
    throw unknown(copy, t('commands.repo.delete.pushed.runNotSaid'));
  }
}

/** The row of the copy, from every datastore that the config knows on the machine. Undefined when none of them lists it. */
export async function findCopyRow(
  copy: PushedCopy,
  debug?: boolean
): Promise<{ row: Record<string, unknown>; datastore?: string } | undefined> {
  const { record, machine } = copy;
  for (const datastore of [undefined, ...(await namedMountsOn(machine))]) {
    const row = await probeRepoRow(record.repositoryGuid, machine, { datastore, debug });
    if (row === undefined) throw unknown(copy, t('services.move.noWord'));
    if (row !== null) return { row, ...(datastore !== undefined && { datastore }) };
  }
  return undefined;
}

/** Look for the disk. Throws when it is in use, or when nobody knows. */
export async function lookAtCopy(copy: PushedCopy, debug?: boolean): Promise<CopyDisk> {
  const { record, machine } = copy;
  const guid = record.repositoryGuid;
  const found = await findCopyRow(copy, debug);
  if (found) {
    const { row, ...place } = found;
    await assertClosed(copy, row);
    return { is: 'there', ...place };
  }
  const list = await listDeleted(machine, { repository: guid, debug }).catch((error: unknown) => {
    throw unknown(copy, reasonOf(error));
  });
  const entry = entryOf(list, guid);
  if (entry) return { is: 'aside', entry };
  // A list without it proves nothing by itself: a datastore that is not mounted has an empty one.
  if (list.error === null && list.lives === false) return { is: 'gone' };
  throw unknown(copy, list.error === null ? t('services.move.noWord') : machineWords(list.error));
}

/**
 * Refuse while a move of the repository is open. Its source keeps the note of it: that is the home, since the config has the new
 * place from the first arrival on, or the machine of the copy. A machine that is not in the config any more ends no move.
 */
export async function assertNoMove(copy: PushedCopy): Promise<void> {
  const { key: repository, record, home, machine } = copy;
  const guid = record.repositoryGuid;
  const machines = await configMachines();
  for (const from of [home, machine].filter((one) => machines.includes(one))) {
    const list = await listDeleted(from, { asIs: true, olderHasNone: true }).catch(
      (error: unknown) => {
        const reason = reasonOf(error);
        throw stateMismatch(
          t('commands.repo.delete.pushed.moveUnknown', { repository, from, reason })
        );
      }
    );
    const isOnItsWay =
      list.deleted.some((entry) => sameGuid(entry.guid, guid) && isMoveOpen(entry)) ||
      (list.arriving ?? []).some((one) => sameGuid(one.guid, guid));
    if (isOnItsWay) {
      throw stateMismatch(t('commands.repo.delete.pushed.moveOpen', { repository, from }));
    }
    if (list.error !== null) {
      const reason = machineWords(list.error);
      throw stateMismatch(
        t('commands.repo.delete.pushed.moveUnknown', { repository, from, reason })
      );
    }
  }
}

/** Take the machine out of the push record. The entry is read again, since it can be another one by now. */
export async function forgetPush({ key, record, machine }: PushedCopy): Promise<string[]> {
  const now = await configService.getRepository(key);
  if (!now || !sameGuid(now.repositoryGuid, record.repositoryGuid)) return [];
  const left = Object.fromEntries(
    Object.entries(now.pushState ?? {}).filter(([one]) => one !== machine)
  );
  const pushState = Object.keys(left).length > 0 ? left : undefined;
  const gone = Object.fromEntries(
    Object.entries(now.pushState ?? {}).filter(([one]) => one === machine)
  );
  await noteBasesOf(configService.getEffectiveConfigName(), [[key, { ...now, pushState: gone }]]);
  await configService.addRepository(key, { ...now, pushState });
  return Object.keys(left);
}
