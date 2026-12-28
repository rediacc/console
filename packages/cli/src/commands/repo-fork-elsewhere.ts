/**
 * `repo fork <ref> --tag <tag> --to <machine>`: a fork of an app on another machine, in one command.
 *
 * An app and its forks have one place in the config, so a fork on another machine gets a family of its own there, named after the
 * app and the machine. It keeps the GUID that the fork step gives it, and its record names its parent, so it stays a fork.
 */

import { t } from '../i18n/index.js';
import { parseRef } from '../services/addressing/ref-parser.js';
import { configService } from '../services/config/config-resources.js';
import { isMadeByFork } from '../services/config/grand-tag.js';
import type { RepositoryConfig } from '../types/index.js';
import { ValidationError } from '../utils/errors.js';

/** The longest label that a name in the config, and in an address, can be. */
const LONGEST_LABEL = 63;

/** What a fork on another machine is made from and where it goes. */
export interface Elsewhere {
  /** The parent, by its key in the config. */
  parent: string;
  config: RepositoryConfig;
  tag: string;
  to: string;
}

const grandOf = ({ grandGuid, repositoryGuid }: RepositoryConfig): string =>
  grandGuid ?? repositoryGuid;

const isAt = ({ placement }: RepositoryConfig, machine: string): boolean =>
  placement !== undefined && 'machine' in placement && placement.machine === machine;

/** The key of the fork in the config: `<app>-<machine>:<tag>`. */
export function elsewhereKey({ parent, tag, to }: Omit<Elsewhere, 'config'>): string {
  const family = `${parseRef(parent).name}-${to}`;
  if (family.length > LONGEST_LABEL) {
    throw new ValidationError(
      t('commands.repo.fork.elsewhereNameTooLong', { family, machine: to })
    );
  }
  return `${family}:${tag}`;
}

/**
 * The fork that an earlier run of this very command has registered, or undefined when the name is free. It refuses, before anything
 * is written, a family that holds anything but forks of the same app on that machine, and a fork of another parent.
 */
export async function earlierRun(meant: Elsewhere): Promise<RepositoryConfig | undefined> {
  const { parent, config, to } = meant;
  const key = elsewhereKey(meant);
  const [family] = key.split(':');
  const relatives = (await configService.listRepositories()).filter(
    ({ name }) => name.split(':')[0] === family
  );
  const isForeign = relatives.some(
    ({ config: one }) => !isMadeByFork(one) || one.grandGuid !== grandOf(config) || !isAt(one, to)
  );
  if (isForeign) {
    const app = parseRef(parent).name;
    throw new ValidationError(
      t('commands.repo.fork.elsewhereFamilyTaken', { family, app, machine: to })
    );
  }
  const same = relatives.find(({ name }) => name === key)?.config;
  if (same && same.parentGuid !== config.repositoryGuid) {
    throw new ValidationError(t('commands.repo.fork.elsewhereOther', { name: key }));
  }
  return same;
}
