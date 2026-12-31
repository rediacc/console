/**
 * The copies of moves that wait on a machine, by the name that this config has for their app.
 *
 * The machine knows a GUID only, and the one that the app comes from decides. So the commands come from here: the one that goes on with
 * the move, and the one that gives it up.
 */

import { t } from '../../i18n/index.js';
import { configService } from '../../services/config/config-resources.js';
import { shortArchived, shortName } from '../../services/config/short-name.js';
import { coverage } from '../../services/core/outside-names.js';
import { sameGuid } from '../../services/repo/deleted-week.js';
import { machineOf } from '../../services/repo/machine-of.js';
import { moveCommand } from '../../services/repo/move.js';
import { isPersonAtTerminal } from '../repo-policy-lineage.js';
import type { LeftDisk, LeftDisks } from './left-disks.js';

/** What this config knows of the app of a copy. */
interface Known {
  name: string;
  /** Goes on with the move. Missing for an app that is deleted: it has nothing to go on with. */
  go_on?: string;
  /**
   * Gives the move up and removes the copy, so a person at a terminal alone hears it. Missing too once the config has the app on this
   * machine: then its old one has given it away.
   */
  give_up?: string;
}

/** A family moves as a whole. `repo migrate` takes its bare name for the original always, so that is what the command has, also for a fork. */
async function knownApps(machine: string): Promise<(guid: string) => Promise<Known | undefined>> {
  const live = await configService.listRepositories();
  const archived = await configService.listArchivedRepositories();
  const isCovered = coverage();
  const isForPerson = isPersonAtTerminal();
  const move = (name: string) => moveCommand({ name, to: machine, keepSource: false });
  return async (guid) => {
    if (!isCovered(guid)) return undefined;
    const own = live.find(({ config }) => sameGuid(config.repositoryGuid, guid));
    if (!own) {
      const gone = archived.filter((record) => sameGuid(record.repositoryGuid, guid));
      if (gone.length !== 1) return undefined;
      const name = shortArchived(gone[0]);
      return { name, ...(isForPerson && { give_up: `${move(name)} --abandon` }) };
    }
    const goOn = move(own.name.split(':')[0]);
    const canGiveUp = isForPerson && (await machineOf(own.config.placement)) !== machine;
    const name = shortName(own.name);
    return { name, go_on: goOn, ...(canGiveUp && { give_up: `${goOn} --abandon` }) };
  };
}

/** The disks with the names and the commands. A config that cannot be read changes nothing: the GUIDs stay. */
export async function withMovesOf(left: LeftDisks, machine: string): Promise<LeftDisks> {
  if (!left.disks.some(({ kind }) => kind === 'waiting')) return left;
  try {
    const known = await knownApps(machine);
    const named = async (disk: LeftDisk): Promise<LeftDisk> =>
      disk.kind === 'waiting' ? { ...disk, ...(await known(disk.guid)) } : disk;
    return { ...left, disks: await Promise.all(left.disks.map(named)) };
  } catch {
    return left;
  }
}

/** A line for each copy whose app this config has. */
export function waitingLines(disks: readonly LeftDisk[]): string[] {
  return disks.flatMap(({ guid, name, go_on: goOn, give_up: giveUp }) => {
    if (name === undefined) return [];
    const said = [t('commands.machine.health.waitingCopy', { name, guid })];
    if (goOn === undefined) said.push(t('commands.machine.health.waitingDeleted', { name }));
    else said.push(t('commands.machine.health.waitingGoOn', { command: goOn }));
    if (giveUp !== undefined)
      said.push(t('commands.machine.health.waitingGiveUp', { command: giveUp }));
    return [said.join('. ')];
  });
}
