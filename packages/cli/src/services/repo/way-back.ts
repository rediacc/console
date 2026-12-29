/** What to do about a name that the config has in its archive only, because the app was deleted. */

import { t } from '../../i18n/index.js';
import type { NextAction } from '../../types/errors.js';
import type { ArchivedRepository } from '../../types/index.js';
import { configService } from '../config/config-resources.js';
import { asideIsOver, meantArchived } from '../config/config-resources-archive.js';
import { areNamesHidden } from '../core/request-context.js';

/** The records of `key` whose disk a machine keeps, as far as the archive says. */
async function keptOf(key: string): Promise<ArchivedRepository[]> {
  try {
    const archive = await configService.listArchivedRepositories();
    return meantArchived(archive, key).filter((record) => record.asideOn !== undefined);
  } catch {
    return [];
  }
}

/**
 * The command that brings back the app or copy `key`, a name that no entry in use has. The archive says it, and no machine is asked. A disk
 * is kept at least until its time is over, and can be there longer: after that the command is the one that asks the machine.
 * Undefined when no machine keeps a disk of it, when the archive cannot be read, since the refusal that this belongs to stands without
 * it, and for a connection with limits, which hears of no deleted app here.
 */
export async function wayBackOf(key: string): Promise<NextAction | undefined> {
  if (areNamesHidden()) return undefined;
  const kept = await keptOf(key);
  if (kept.length === 0) return undefined;
  if (kept.every(asideIsOver)) {
    return {
      summary: t('commands.repo.undelete.deletedOver', { name: key }),
      options: [
        {
          description: t('commands.repo.undelete.seeList'),
          run: `rdc repo deleted list -m ${kept[0].asideOn}`,
        },
      ],
    };
  }
  return {
    summary: t('commands.repo.undelete.deletedName', { name: key }),
    options: [
      { description: t('commands.repo.undelete.bringBack'), run: `rdc repo undelete ${key}` },
    ],
  };
}
