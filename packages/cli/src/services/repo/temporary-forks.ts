/**
 * The temporary copy that `repo fork --to <machine>` makes beside the app before it is sent.
 *
 * The entry of the fork names the machine it goes to, so nothing else says where the temporary copy lies. It is written down before
 * it is made, and the note goes with it. When the fork is given up in the middle, its delete finds it by the note.
 */

import { t } from '../../i18n/index.js';
import type { RdcConfig } from '../../types/index.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';
import { configService } from '../config/config-resources.js';
import { editLeftCopies } from '../config/left-copies.js';
import { machineExists } from '../config/machine-gone-repos.js';
import { outputService } from '../core/output.js';
import { getExecutor } from '../executor/executor-factory.js';
import { machineWords } from './machine-words.js';
import { listRepoGuids } from './repo-mount-check.js';

type Notes = NonNullable<NonNullable<RdcConfig['leftCopies']>['temporaryForks']>;

const edit = (change: (notes: Notes) => Notes): Promise<void> =>
  editLeftCopies(configService.getEffectiveConfigName(), 'temporaryForks', change);

/** Write down where the temporary copy with this GUID is going to lie. */
export async function noteTemporaryFork(guid: string, place: TemporaryPlace): Promise<void> {
  const { machine, datastore } = place;
  const since = new Date().toISOString();
  await edit((notes) => ({
    ...notes,
    [guid]: { machine, since, ...(datastore !== undefined && { datastore }) },
  }));
}

const noteOf = async (guid: string): Promise<Notes[string] | undefined> =>
  (await configService.getCurrent())?.leftCopies?.temporaryForks?.[guid];

/** The temporary copy is gone. */
export async function forgetTemporaryFork(guid: string): Promise<void> {
  if ((await noteOf(guid)) === undefined) return;
  await edit((notes) => Object.fromEntries(Object.entries(notes).filter(([one]) => one !== guid)));
}

export interface TemporaryPlace {
  machine: string;
  /** The mount of the datastore; undefined for the default one. */
  datastore?: string;
}

/** What became of a temporary copy: whether its disk is gone, and why it or its note is still there. */
export interface TemporaryEnd {
  isGone: boolean;
  reason?: string;
}

const reasonOf = (error: unknown): string =>
  machineWords(error instanceof Error ? error.message : String(error));

/** Why the disk is still on the machine; undefined when it is gone. A call that is still at work has removed nothing yet. */
async function whyDiskStays(
  guid: string,
  { machine, datastore }: TemporaryPlace,
  debug?: boolean
): Promise<string | undefined> {
  const reason = await getExecutor()
    .execute({
      functionName: 'repository_delete',
      machineName: machine,
      ...(datastore !== undefined && { datastore }),
      params: { repository: guid, network_id: 0, now: true },
      quietSpinners: true,
      probe: true,
      debug,
    })
    .then(({ success, state, error, exitCode }) => {
      if (success && state !== 'running') return undefined;
      return machineWords(error ?? (state === 'running' ? state : `exit ${exitCode}`));
    }, reasonOf);
  return reason !== undefined && (await isThere(machine, guid, datastore)) ? reason : undefined;
}

/**
 * Delete the temporary copy with this GUID: the disk, and last its note. It has no base copies, since its push asks for none. What
 * became of it is the answer. What that means for the command, and what a person hears of it, is for the caller.
 */
export async function deleteTemporaryFork(
  guid: string,
  place: TemporaryPlace,
  debug?: boolean
): Promise<TemporaryEnd> {
  const reason = await whyDiskStays(guid, place, debug);
  if (reason !== undefined) return { isGone: false, reason };
  return await forgetTemporaryFork(guid).then(
    () => ({ isGone: true }),
    (error: unknown) => ({ isGone: true, reason: reasonOf(error) })
  );
}

/**
 * End the temporary copy of a fork that is given up. It throws when that is not done, and the caller has changed nothing by then, so
 * the same delete tries again. A machine that has left the config cannot be asked any more.
 */
export async function endTemporaryFork(name: string, guid: string, debug?: boolean): Promise<void> {
  const note = await noteOf(guid);
  if (note === undefined) return;
  const config = await configService.getCurrent();
  if (!config || !machineExists(config, note.machine)) return await forgetTemporaryFork(guid);
  const { machine } = note;
  const { isGone, reason = '' } = await deleteTemporaryFork(guid, note, debug);
  if (!isGone) {
    const about = { repository: name, machine, reason };
    throw stateMismatch(t('commands.repo.delete.temporaryStays', about));
  }
  if (reason !== '') throw stateMismatch(reason);
  outputService.info(t('commands.repo.delete.temporaryGone', { repository: name, machine }));
}

/** Whether the machine has the disk. One that does not say it counts as having it. */
const isThere = (machine: string, guid: string, datastore?: string): Promise<boolean> =>
  listRepoGuids(machine, { datastore }).then(
    (guids) => guids.has(guid.toLowerCase()),
    () => true
  );
