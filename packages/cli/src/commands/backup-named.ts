/**
 * Which repository a backup command means by a bare name. A family can outlive its app: `shop` was deleted, `shop:test` was not, and
 * a bare name goes to what is left. For a command that reads or proves the backups of one repository that is the wrong one, however
 * clearly it is said afterwards.
 *
 * Commands about a whole lineage (`manifests`, `retention`, `verify --store`, `repair`, `purge`) are not asked: the fork has the
 * lineage of its app, so there the bare name still means what it says.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import { parseRef } from '../services/addressing/ref-parser.js';
import { configService } from '../services/config/config-resources.js';
import { isForkConfig } from '../services/config/grand-tag.js';
import { ValidationError } from '../utils/errors.js';

const APP_TAG = DEFAULTS.REPOSITORY.TAG;

/** Refuse a bare name whose app is not in the config any more, with the way to its backups. */
export async function assertNamesTheApp(ref: string): Promise<void> {
  const { name, tag } = parseRef(ref);
  if (tag !== undefined) return;
  const record = await configService.getRepository(name);
  // An app that an older rdc has restored looks like a fork, and is under the tag of an app.
  if (!record?.tag || record.tag === APP_TAG || !isForkConfig(record)) return;
  throw new ValidationError(await whereTheAppIs(name, `${name}:${record.tag}`));
}

async function whereTheAppIs(name: string, fork: string): Promise<string> {
  const archived = (await configService.listArchivedRepositories()).filter(
    (record) => record.name === name && (record.tag ?? APP_TAG) === APP_TAG
  );
  const back = archived.map(
    ({ repositoryGuid }) => `rdc repo admin archive restore ${repositoryGuid}`
  );
  const way =
    back.length > 0
      ? `Its backups can still be read. Put its record back first, and repeat the command: ${back.join(', or ')}`
      : 'It is not in the archive of this config either, and its disk password was in that record: use a config that still has it';
  return `"${name}" is not in this config any more, only a fork of it: ${fork}. Nothing was done. ${way}. For the fork, use its own name: ${fork}`;
}
