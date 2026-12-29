/** What to do about a name that the config has in its archive only, because the app was deleted. */

import { t } from '../../i18n/index.js';
import type { NextAction } from '../../types/errors.js';
import { configService } from '../config/config-resources.js';
import { meantArchived } from '../config/config-resources-archive.js';
import { areNamesHidden } from '../core/request-context.js';

/** Whether the archive says that a machine keeps a disk of `key`. */
async function isKept(key: string): Promise<boolean> {
  try {
    const archive = await configService.listArchivedRepositories();
    return meantArchived(archive, key).some((record) => record.asideOn !== undefined);
  } catch {
    return false;
  }
}

/**
 * The command that brings back the app or copy `key`, a name that no entry in use has. The archive says it, and no machine is asked.
 * Undefined when no machine keeps a disk of it, when the archive cannot be read, since the refusal that this belongs to stands without
 * it, and for a connection with limits, which hears of no deleted app here.
 */
export async function wayBackOf(key: string): Promise<NextAction | undefined> {
  if (areNamesHidden() || !(await isKept(key))) return undefined;
  return {
    summary: t('commands.repo.undelete.deletedName', { name: key }),
    options: [
      { description: t('commands.repo.undelete.bringBack'), run: `rdc repo undelete ${key}` },
    ],
  };
}
