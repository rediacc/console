/**
 * Which configs of this computer have the home of a repository on a machine.
 *
 * A disk that a push has sent is a copy for the config that sent it. Another config can have the same repository there as its own,
 * and then the disk is no copy for that one.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { t } from '../../i18n/index.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';
import { configService } from '../config/config-resources.js';
import { placementMachine } from '../config/machine-gone-repos.js';
import { isSameServer, type Server, serverOf, sharesCode } from '../config/same-server.js';
import { sameGuid } from './deleted-week.js';
import { copiesOf, hidesRepositories } from './prune.js';

/** A config that has or can have the home of a repository on a machine. */
export interface HomeThere {
  config: string;
  /** Its name for that machine, when only the machine code says that it is the same one. */
  sameCode?: string;
}

/** Whether the address leaves open that `home`, a machine of another config, is `place`. Each config has its own names. */
function canBe(config: RdcConfig, home: string | undefined, { ip }: Server): boolean {
  const there = home === undefined ? undefined : serverOf(config, home).ip;
  return there === undefined || ip === undefined || there === ip;
}

/** The homes that a config has for a repository, one for each entry of it. */
const homesOf = (config: RdcConfig, guid: string): (string | undefined)[] =>
  Object.values(config.resources?.repositories ?? {})
    .filter(({ tags }) => Object.values(tags).some((one) => sameGuid(one.repositoryGuid, guid)))
    .map(({ placement }) => placementMachine(config, placement));

/** The home of the repository there in one config, its stored copy included. Undefined when it is elsewhere. */
async function homeIn(name: string, guid: string, place: Server): Promise<HomeThere | undefined> {
  const isCurrent = name === configService.getCurrentName();
  for (const config of await copiesOf(name)) {
    if (hidesRepositories(config)) throw new Error(t('services.prune.sealedRepositories'));
    const isThere = (home: string | undefined) =>
      isCurrent
        ? home !== undefined && isSameServer(serverOf(config, home), place)
        : canBe(config, home, place);
    const homes = homesOf(config, guid);
    if (homes.some(isThere)) return { config: name };
    const sameCode = homes.find(
      (home) => home !== undefined && sharesCode(serverOf(config, home), place)
    );
    if (sameCode !== undefined) return { config: name, sameCode };
  }
  return undefined;
}

/** The configs that have it there, or do not say clearly that they have it elsewhere. Throws when one cannot be read. */
export async function configsWithHomeOn(guid: string, machine: string): Promise<HomeThere[]> {
  const place = serverOf(await configService.getCurrent(), machine);
  const names = new Set([configService.getCurrentName(), ...(await configFileStorage.list())]);
  const found: HomeThere[] = [];
  const unreadable: string[] = [];
  for (const name of names) {
    try {
      const home = await homeIn(name, guid, place);
      if (home) found.push(home);
    } catch (error) {
      unreadable.push(`${name} (${error instanceof Error ? error.message : String(error)})`);
    }
  }
  if (unreadable.length > 0) {
    const about = { count: unreadable.length, names: unreadable.join(', ') };
    throw stateMismatch(t('services.prune.unreadableConfigs', about));
  }
  return found;
}
