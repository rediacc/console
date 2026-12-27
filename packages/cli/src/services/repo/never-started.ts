/**
 * A copy that a push, a pull or a move has brought and that nobody has started on this machine yet.
 *
 * The machine starts it only when a person names it: no boot, no regular check and no `repo up --all` does. A name goes to the machine
 * that the config has for it, so the command for the start depends on that. A pushed copy lies on another machine, and there the
 * config has to learn first that the app has a new place.
 */

import { t } from '../../i18n/index.js';
import { configService } from '../config/config-resources.js';
import { sameGuid } from './deleted-week.js';
import { machineOf } from './machine-of.js';

/** The name without the tag that everything has. */
export const shortName = (name: string): string => name.replace(/:latest$/, '');

/** How the copy of `name` on `machine` is started, when the config has the app on `home`. */
export function startWay(name: string, machine: string, home: string | undefined): string {
  const about = { name: shortName(name), machine, home };
  if (home === undefined || home === machine) return t('services.neverStarted.here', about);
  return t('services.neverStarted.elsewhere', about);
}

/** The same for a GUID that a machine names. One without an entry in this config has no name to start it by. */
export async function startWayOf(guid: string, machine: string): Promise<string> {
  const known = await configService.listRepositories().catch(() => []);
  const entry = known.find(({ config }) => sameGuid(config.repositoryGuid, guid));
  if (!entry) return t('services.neverStarted.unknown');
  return startWay(entry.name, machine, await machineOf(entry.config.placement));
}

/** The last sentence of a push: what arrived does not run there. */
export async function afterPush(repository: string, target: string): Promise<string> {
  const entry = await configService.getRepository(repository).catch(() => undefined);
  const home = await machineOf(entry?.placement);
  const way = startWay(repository, target, home);
  return `${t('services.neverStarted.pushed', { machine: target })} ${way}`;
}

/** The last sentence of a pull or a restore onto the machine of the config. */
export const notRunningYet = (repository: string): string =>
  t('services.neverStarted.notRunning', { name: shortName(repository) });
