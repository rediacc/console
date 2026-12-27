/**
 * `repo admin orphan adopt <guid>@<machine> --key-of <repository>`: a config entry for a disk that a machine has and that no
 * config names any more, with the disk key of another repository. For an app that lost its entry while a fork of it still has the
 * same key. Only a person at a terminal may do it, since it gives a key to a disk that nobody has named.
 *
 * The key is taken over as it is. Whether it opens the disk shows at the next start, and the entry says nothing else.
 */

import { isValidGuid } from '@rediacc/shared/validation';
import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { meantArchived } from '../services/config/config-resources-archive.js';
import { liveNamed } from '../services/config/live-by-name.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext } from '../services/core/request-context.js';
import type { DeletedEntry } from '../services/repo/deleted-contract.js';
import { entryOf, listDeleted } from '../services/repo/deleted-week.js';
import { configsThatKnow } from '../services/repo/prune.js';
import { type ListedRepo, listRepos } from '../services/repo/repo-mount-check.js';
import { ERROR_CODES } from '../types/errors.js';
import type { RepositoryConfig } from '../types/index.js';
import { isAgentEnvironment } from '../utils/agent-guard.js';
import { ambiguous, CliExitError, notFound, stateMismatch } from '../utils/cli-exit-error.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { generateSSHKeyPair } from '../utils/ssh-keygen.js';
import { utcTime } from '../utils/utc-time.js';
import { assertMachineExists } from './_validate.js';

interface AdoptOptions {
  keyOf: string;
  as?: string;
  debug?: boolean;
}

/** A disk on a machine: one that is in use there, or a deleted one that is kept for its week. */
interface FoundDisk {
  living?: ListedRepo;
  kept?: DeletedEntry;
}

function parseDisk(ref: string): { guid: string; machine: string } {
  const [guid, machine, ...rest] = ref.split('@');
  if (!isValidGuid(guid) || !machine || rest.length > 0) {
    throw new ValidationError(t('commands.repo.admin.orphan.delete.badRef', { ref }));
  }
  return { guid: guid.toLowerCase(), machine };
}

/** The live repository or the archived record whose key is meant, exactly one. */
async function keyHolder(
  ref: string,
  disk: string
): Promise<RepositoryConfig & { credential: string }> {
  const live = await liveNamed(ref);
  const archived = meantArchived(await configService.listArchivedRepositories(), ref);
  const holders = live ? [live] : archived;
  const keys = new Set(holders.map((holder) => holder.credential).filter(Boolean));
  if (keys.size > 1) {
    throw ambiguous(t('commands.repo.admin.orphan.adopt.keyAmbiguous', { ref }), {
      next: {
        summary: t('commands.repo.deleted.ambiguousNext'),
        options: archived.map(({ name, tag, repositoryGuid, deletedAt }) => ({
          description: t('commands.repo.admin.orphan.adopt.keyOfOne', {
            name: `${name}:${tag}`,
            deletedAt,
          }),
          run: `rdc repo admin orphan adopt ${disk} --key-of ${repositoryGuid}`,
        })),
      },
    });
  }
  const holder = holders.find((one) => one.credential);
  if (!holder?.credential) throw notFound(t('commands.repo.admin.orphan.adopt.noKey', { ref }));
  return { ...holder, credential: holder.credential };
}

/** Refuse a GUID that a config of this computer knows already: that entry has the right key, or can be brought back. */
async function assertUnknown(guid: string): Promise<void> {
  const isSame = (r: { repositoryGuid: string }) => r.repositoryGuid.toLowerCase() === guid;
  const live = (await configService.listRepositories()).find((r) => isSame(r.config));
  if (live) {
    throw stateMismatch(t('commands.repo.admin.orphan.adopt.known', { guid, name: live.name }));
  }
  const archived = (await configService.listArchivedRepositories()).find(isSame);
  if (!archived) {
    const elsewhere = await configsThatKnow(guid);
    if (elsewhere.length === 0) return;
    const configs = elsewhere.join(', ');
    throw stateMismatch(t('commands.repo.admin.orphan.adopt.knownElsewhere', { guid, configs }));
  }
  throw stateMismatch(
    t('commands.repo.admin.orphan.adopt.archived', { guid, name: archived.name }),
    {
      next: {
        summary: t('commands.repo.admin.orphan.adopt.archivedNext'),
        options: [
          {
            description: t('commands.repo.admin.orphan.adopt.archivedRestore'),
            run: `rdc repo admin archive restore ${guid}`,
          },
        ],
      },
    }
  );
}

async function findDisk(guid: string, machine: string, debug?: boolean): Promise<FoundDisk> {
  const living = (await listRepos(machine, { debug })).find((r) => r.guid === guid);
  if (living) return { living };
  const kept = entryOf(await listDeleted(machine, { debug, repository: guid }), guid);
  if (kept) return { kept };
  throw notFound(t('commands.repo.admin.orphan.adopt.notThere', { guid, machine }));
}

/** The name of the entry: `--as`, else the name that the machine has. A fork needs a tag of its own. */
function nameOf(guid: string, { living, kept }: FoundDisk, as: string | undefined): string {
  const name = as ?? living?.repoName ?? kept?.name ?? undefined;
  if (!name) throw new ValidationError(t('commands.repo.admin.orphan.adopt.needsName', { guid }));
  if (living?.isFork && !name.includes(':')) {
    throw new ValidationError(t('commands.repo.admin.orphan.adopt.needsTag', { name }));
  }
  return name;
}

/** Refuse a name whose family lives elsewhere. A family has one place, so the entry would say of the disk that it is there. */
async function assertSamePlace(name: string, machine: string): Promise<void> {
  const [family] = name.split(':');
  const relative = (await configService.listRepositories()).find(
    (r) => r.name.split(':')[0] === family
  );
  const place = relative?.config.placement;
  if (!relative || (place && 'machine' in place && place.machine === machine)) return;
  const about = { name, relative: relative.name, machine, family };
  if (!place) throw stateMismatch(t('commands.repo.admin.orphan.adopt.familyNowhere', about));
  throw stateMismatch(
    'machine' in place
      ? t('commands.repo.admin.orphan.adopt.familyOnMachine', { ...about, other: place.machine })
      : t('commands.repo.admin.orphan.adopt.familyInDatastore', {
          ...about,
          other: place.datastore,
        })
  );
}

function assertPersonHere(): void {
  if (currentRequestContext() === undefined && !isAgentEnvironment()) return;
  throw new CliExitError(
    ERROR_CODES.PERMISSION_DENIED,
    t('commands.repo.admin.orphan.adopt.personOnly'),
    { details: ['AGENT_BLOCKED'] }
  );
}

type Holder = Awaited<ReturnType<typeof keyHolder>>;

const liveEntry = (guid: string, machine: string, disk: FoundDisk, holder: Holder) => {
  const { networkId, isFork, grandGuid } = disk.living ?? {};
  const { privateKey: sshPrivateKey, publicKey: sshPublicKey } = generateSSHKeyPair();
  const original = grandGuid ?? holder.grandGuid ?? holder.repositoryGuid;
  return {
    repositoryGuid: guid,
    credential: holder.credential,
    ...{ sshPrivateKey, sshPublicKey, placement: { machine } },
    ...(networkId !== undefined && { networkId }),
    ...(isFork && { grandGuid: original }),
  };
};

/** Where a deleted one lies: its record belongs into the archive, from where an undelete takes it. */
const asideOfKept = ({ earliestEnd, until, datastore }: DeletedEntry, asideOn: string) => {
  const end = earliestEnd ?? until;
  const asideUntil = end === null ? new Date().toISOString() : utcTime(end);
  return { asideUntil, asideOn, asideIn: datastore };
};

async function handleAdopt(ref: string, options: AdoptOptions): Promise<void> {
  assertPersonHere();
  const { guid, machine } = parseDisk(ref);
  await assertMachineExists(machine);
  await assertUnknown(guid);
  const holder = await keyHolder(options.keyOf, `${guid}@${machine}`);
  const disk = await findDisk(guid, machine, options.debug);
  const name = nameOf(guid, disk, options.as);
  if (await liveNamed(name)) {
    throw stateMismatch(t('commands.repo.admin.orphan.adopt.nameTaken', { name }));
  }
  await assertSamePlace(name, machine);

  const { askInPerson } = await import('../utils/prompt.js');
  const about = { guid, machine, name, holder: options.keyOf };
  if (!(await askInPerson(t('commands.repo.admin.orphan.adopt.confirm', about)))) {
    outputService.info(t('status.cancelled'));
    return;
  }
  const { kept } = disk;
  await configService.addRepository(name, liveEntry(guid, machine, disk, holder));
  if (kept) await configService.archiveRepository(name, asideOfKept(kept, machine));
  const command = kept ? `rdc repo undelete ${guid}@${machine}` : `rdc repo up ${name}`;
  outputService.success(t('commands.repo.admin.orphan.adopt.completed', { ...about, command }));
  if (getOutputFormat() === 'table') return;
  outputService.print({ guid, machine, name, archived: kept !== undefined }, getOutputFormat());
}

export function registerRepoOrphanAdopt(orphan: Command): void {
  orphan
    .command('adopt')
    .summary(t('commands.repo.admin.orphan.adopt.descriptionShort'))
    .description(t('commands.repo.admin.orphan.adopt.description'))
    .argument('<ref>', t('commands.repo.admin.orphan.adopt.refArgument'))
    .requiredOption('--key-of <repository>', t('commands.repo.admin.orphan.adopt.keyOfOption'))
    .option('--as <name>', t('commands.repo.admin.orphan.adopt.asOption'))
    .option('--debug', t('options.debug'))
    .action(async (ref: string, options: AdoptOptions) => {
      try {
        await handleAdopt(ref, options);
      } catch (error) {
        handleError(error);
      }
    });
}
