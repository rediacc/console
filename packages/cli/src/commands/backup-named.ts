/**
 * Which repository a backup command means by a bare name. A family can outlive its app: `shop` was deleted, `shop:test` was not, and
 * a bare name goes to what is left. For a command that reads or proves the backups of one repository that is the wrong one, however
 * clearly it is said afterwards.
 *
 * Commands about a whole lineage (`manifests`, `retention`, `verify --store`, `repair`, `purge`) are not asked: the fork has the
 * lineage of its app, so there the bare name still means what it says.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import type { ArchivedRepository } from '@rediacc/shared/config-schema';
import { configFileStorage } from '../adapters/config-file-storage.js';
import { parseRef } from '../services/addressing/ref-parser.js';
import { FOR_THE_PERSON } from '../services/backup/backup-line-list.js';
import { type BackupLine, linesOfFamily, placementOf } from '../services/backup/backup-lines.js';
import { configService } from '../services/config/config-resources.js';
import { isForkConfig } from '../services/config/grand-tag.js';
import { isAgentEnvironment } from '../utils/agent-guard.js';
import { notFound } from '../utils/cli-exit-error.js';
import { ValidationError } from '../utils/errors.js';

const APP_TAG = DEFAULTS.REPOSITORY.TAG;
const NAMES_SHOWN = 8;

type Named = NonNullable<Awaited<ReturnType<typeof configService.getRepository>>>;

/**
 * Refuse a bare name whose app is not in the config any more, with the way to its backups. `deletes` is the snapshot that a command
 * deletes. `reads` is for a command that reads a backup: it also refuses a name that this config does not have at all.
 */
export async function assertNamesTheApp(
  ref: string,
  { reads = false, deletes }: { reads?: boolean; deletes?: string } = {}
): Promise<void> {
  const { name, tag } = parseRef(ref);
  const record = await configService.getRepository(tag === undefined ? name : `${name}:${tag}`);
  if (!record) {
    if (reads) throw notFound(await whereItCanBe(name, tag));
    return;
  }
  // An app that an older rdc has restored looks like a fork, and is under the tag of an app.
  if (tag !== undefined || !record.tag || record.tag === APP_TAG || !isForkConfig(record)) return;
  const fork = `${name}:${record.tag}`;
  const way = await wayToTheApp(name, fork, record, deletes);
  throw new ValidationError(
    `"${name}" is not in this config any more, only a fork of it: ${fork}. Nothing was done. ${way}. For the fork, use its own name: ${fork}`
  );
}

/** The commands that put a deleted record back. A bare name means the app, whatever tag that had. */
async function fromTheArchive(name: string, tag?: string): Promise<string | undefined> {
  const isMeant = (record: ArchivedRepository) =>
    tag === undefined
      ? (record.tag ?? APP_TAG) === APP_TAG || !isForkConfig(record)
      : (record.tag ?? APP_TAG) === tag;
  const archived = (await configService.listArchivedRepositories()).filter(
    (record) => record.name === name && isMeant(record)
  );
  if (archived.length === 0) return undefined;
  const back = archived.map((r) => `rdc repo admin archive restore ${r.repositoryGuid}`);
  return `Its backups can still be read. Put its record back first, and repeat the command: ${back.join(', or ')}`;
}

async function wayToTheApp(
  name: string,
  fork: string,
  record: Named,
  deletes?: string
): Promise<string> {
  const back = await fromTheArchive(name);
  if (back !== undefined) return back;
  if (deletes !== undefined) {
    return `A backup of the app is deleted under the name of the fork, by a person who types its id: rdc backup snapshots delete ${fork} ${deletes}`;
  }
  if (!record.credential) {
    return 'It is not in the archive of this config either, and its disk password was in that record: use a config that still has it';
  }
  return `A fork has the disk password of its app, so its backups can still be restored, and the app is in the config again then. ${await restoresByTheFork(fork, record)}`;
}

/** One command for the newest backup from each machine: an app that is gone has no machine that would be the right one. */
async function restoresByTheFork(fork: string, record: Named): Promise<string> {
  const app = record.grandGuid ?? record.repositoryGuid;
  const placed = await placementOf(fork);
  const command = (id = '<id>', place = '<machine>') =>
    `rdc backup restore ${fork}@${place} -m <machine> --as <name> --at ${id} --any-stream`;
  const lines = await linesOfFamily(app, app).catch((): BackupLine[] => []);
  const own = lines.filter((line) => line.repositoryGuid === app);
  const ways = own.map(({ machine, anchors }) => {
    // An id begins with its time.
    return `The newest from ${machine}: ${command(Object.values(anchors).sort().at(-1), placed)}`;
  });
  const all =
    ways.length > 0
      ? ways.join('. ')
      : `${command(undefined, placed)}, with a whole id from: rdc backup manifests ${fork} -o json`;
  return isAgentEnvironment() ? `${FOR_THE_PERSON}. ${all}` : all;
}

/** The repositories this config does have, for a name that was only mistyped. */
async function otherNames(): Promise<string[]> {
  const names = (await configService.listRepositories())
    .map(({ name }) => name)
    .sort((a, b) => a.localeCompare(b));
  if (names.length === 0) return [];
  const more = names.length - NAMES_SHOWN;
  const rest = more > 0 ? ` and ${more} more, see rdc repo list` : '';
  return [
    `If the name was mistyped: this config has ${names.slice(0, NAMES_SHOWN).join(', ')}${rest}. If it is right, read on`,
  ];
}

/**
 * A config that does not have the repository cannot open its backups: the disk password is in the config that made it, and the account
 * never gets it. This is what a person reads on a new workstation, on the day the machine and the old workstation are gone.
 */
async function whereItCanBe(name: string, tag?: string): Promise<string> {
  const key = tag === undefined ? name : `${name}:${tag}`;
  const back = await fromTheArchive(name, tag);
  const missing = `"${key}" is not in this config. Nothing was read`;
  if (back !== undefined) return `${missing}. ${back}`;
  const file = configFileStorage.getConfigPath(configService.getEffectiveConfigName());
  return [
    missing,
    ...(await otherNames()),
    'What is missing is its disk password: no backup opens without it, and it is not in the account. It is in the config that the repository was made with',
    'If that config is in config storage, it comes back with "rdc auth login" and then "rdc vault enable". Add the new machine to it, and repeat this command',
    `If it is not, it can still be in the config file of the old workstation, or in a copy of that file: put it beside ${file}, and name it with --config <name>`,
    'Nobody can restore the password when every copy of that file is lost. So that it cannot happen again, keep the config in config storage: rdc vault enable',
  ].join('. ');
}
