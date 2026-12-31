/**
 * `repo admin archive purge [ref] [--all]`: delete archived records for good.
 *
 * An archived record holds the disk key of a deleted repository, often the only copy, and a backup opens with that key
 * alone. So a purge deletes exactly the record it was given, `--all` is the only way to delete more than one, and the
 * question says what is lost. Only a person may destroy a key. An agent is refused whatever flags it passes, except for one
 * named record of a test config (`isTestRecord`), so that a check can clean up behind itself.
 * `config prune --purge-archived` deletes the same records as `--all` and goes through the same refusal and question.
 */

import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import {
  archiveKeyOf,
  findArchivedRepositories,
} from '../services/config/config-resources-archive.js';
import { shortArchived } from '../services/config/short-name.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext } from '../services/core/request-context.js';
import { deleteCommand, keyRef } from '../services/repo/exact-ref.js';
import { findKeptDisks, type KeptDisk } from '../services/repo/kept-disks.js';
import { machineWords } from '../services/repo/machine-words.js';
import type { ArchivedRepository } from '../types/index.js';
import { isAgentEnvironment } from '../utils/agent-guard.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { ambiguous, CliExitError, notFound, stateMismatch } from '../utils/cli-exit-error.js';
import { ValidationError } from '../utils/errors.js';
import { isOpsVmMachine, isOpsVmPlacement, isTestServer } from '../utils/ops-vm.js';
import { personOnly } from '../utils/person-only.js';
import { type StoredBackups, storedBackupsOf } from './repo-archive-backups.js';

export interface ArchivePurgeOptions {
  all?: boolean;
  /** A person gives up the disks that machines still keep, or that nobody could be asked about. */
  keptDisks?: boolean;
  yes?: boolean;
}

/** The refusal of a purge no person has confirmed, naming the command a person runs instead. */
export function purgeRefusal(command: string): CliExitError {
  return personOnly(t('commands.repo.admin.archive.purge.agentRefused', { command }), {
    details: ['AGENT_BLOCKED'],
  });
}

/**
 * Refuse an agent. Inside an executor request the executor has already judged this command: its row in
 * command-reversibility takes a person's security-key tap, and an agent grant is refused by its severity
 * (guards/mcp-irreversible.ts), so nothing is judged twice. A command without that row must not rely on it.
 */
export function assertPersonPurges(command: string): void {
  if (currentRequestContext() !== undefined || !isAgentEnvironment()) return;
  throw purgeRefusal(command);
}

/** Refuse an AI that wants the whole archive gone, at a terminal or in a served request. It hears of no command for it. */
export function assertPersonPurgesAll(): void {
  if (!isAiAsking()) return;
  throw personOnly(t('commands.repo.admin.archive.purge.allForPerson'), {
    details: ['AGENT_BLOCKED'],
  });
}

/**
 * Whether the record is one of a test config: this config names a test account server, and every machine of the record is an
 * ops VM by the address that this config gives it. A record without a machine, or with one that left the config, has no
 * address and is none.
 */
async function isTestRecord({ placement, asideOn }: ArchivedRepository): Promise<boolean> {
  const config = await configService.getCurrent();
  if (!isTestServer(config?.account?.accountServer)) return false;
  if (!(await isOpsVmPlacement(placement))) return false;
  return asideOn === undefined || (await isOpsVmMachine(asideOn));
}

/** Those of `going` whose disk key nothing else holds, neither a live repository nor a record that stays. */
async function lastKeyHolders(
  going: readonly ArchivedRepository[]
): Promise<ReadonlySet<ArchivedRepository>> {
  const archive = await configService.listArchivedRepositories();
  const goes = new Set(going.map(archiveKeyOf));
  const staying = archive.filter((r) => !goes.has(archiveKeyOf(r)));
  const live = (await configService.listRepositories()).map((r) => r.config);
  const held = new Set([...live, ...staying].map((r) => r.credential));
  return new Set(going.filter((r) => r.credential && !held.has(r.credential)));
}

/** What the storage has for the last holder of a key, behind its line in the list. */
function storedWords(backups: StoredBackups): string {
  switch (backups.is) {
    case 'none':
      return t('commands.repo.admin.archive.purge.listedNone');
    case 'stored':
      return t('commands.repo.admin.archive.purge.listedStored', { newest: backups.newest });
    case 'unknown':
      return t('commands.repo.admin.archive.purge.listedUnknown', { reason: backups.reason });
  }
}

/**
 * Ask a person before many records go: each is listed by name and GUID, the last holder of a disk key is marked, with what the storage
 * says of its backups, and the number has to be typed. `--yes` answers only when no last key is among them.
 */
export async function confirmPurgeAll(
  going: readonly ArchivedRepository[],
  options: Pick<ArchivePurgeOptions, 'yes' | 'keptDisks'>
): Promise<boolean> {
  const last = await lastKeyHolders(going);
  for (const record of going) {
    const about = {
      name: shortArchived(record),
      guid: record.repositoryGuid,
      deletedAt: record.deletedAt.slice(0, 10),
    };
    // A report, since the number that is asked for below makes sense only with this list, also with --quiet.
    outputService.report(
      last.has(record)
        ? `${t('commands.repo.admin.archive.purge.listedLastKey', about)}  ${storedWords(await storedBackupsOf(record))}`
        : t('commands.repo.admin.archive.purge.listed', about)
    );
  }
  if (options.yes && last.size === 0) return true;
  if (options.yes) {
    outputService.report(t('commands.repo.admin.archive.purge.yesNotEnough', { count: last.size }));
  }
  const count = going.length;
  const question = t('commands.repo.admin.archive.purge.confirmAll', { count });
  const { askTyped } = await import('../utils/prompt.js');
  if ((await askTyped(withKeptDisks(question, options.keptDisks === true))) === String(count)) {
    return true;
  }
  outputService.info(t('status.cancelled'));
  return false;
}

/** What a person gives up with `--kept-disks`, after the question. */
const withKeptDisks = (question: string, keptDisks: boolean): string =>
  keptDisks ? `${question} ${t('commands.repo.admin.archive.purge.keptDisksLost')}` : question;

/** Why the key of one record has to stay. */
function whyKept({ record, machine, until, reason, lives, isUnasked }: KeptDisk): string {
  const about = { name: shortArchived(record), guid: record.repositoryGuid, machine };
  if (isUnasked && reason !== undefined) {
    return t('commands.repo.admin.archive.purge.keptUnasked', { ...about, reason });
  }
  if (lives && record.asideLeft !== undefined) {
    return t('commands.repo.admin.archive.purge.neverAside', {
      ...about,
      command: deleteCommand(keyRef(about.name), machine),
    });
  }
  if (lives) return t('commands.repo.admin.archive.purge.livesAgain', about);
  if (reason !== undefined) {
    return t('commands.repo.admin.archive.purge.keptUnknown', {
      ...about,
      reason: machineWords(reason),
    });
  }
  const when = until ?? t('commands.repo.admin.archive.purge.noEnd');
  return t('commands.repo.admin.archive.purge.kept', { ...about, until: when });
}

/**
 * The records whose key may go. Each one that stays is named: a machine keeps its disk, or could not say. `isPurge`: a person
 * asked for a purge, and hears of the way to insist.
 */
export async function passOverKept(
  records: readonly ArchivedRepository[],
  isPurge = true
): Promise<ArchivedRepository[]> {
  const kept = await findKeptDisks(records);
  for (const disk of kept) outputService.warn(whyKept(disk));
  if (isPurge && kept.length > 0)
    outputService.info(t('commands.repo.admin.archive.purge.keptPassed'));
  const stays = new Set(kept.map((disk) => archiveKeyOf(disk.record)));
  return records.filter((record) => !stays.has(archiveKeyOf(record)));
}

/** Refuse the purge of a record whose disk a machine keeps, or may keep. */
async function assertNotKept(records: readonly ArchivedRepository[]): Promise<void> {
  const [disk] = await findKeptDisks(records);
  if (!disk) return;
  const anyway = {
    description: t('commands.repo.admin.archive.purge.keptNextAnyway'),
    run: `rdc repo admin archive purge ${disk.record.repositoryGuid} --kept-disks`,
  };
  throw stateMismatch(whyKept(disk), {
    next: {
      summary: t('commands.repo.admin.archive.purge.keptNext'),
      options: [
        {
          description: t('commands.repo.admin.archive.purge.keptNextList'),
          run: disk.isUnasked
            ? 'rdc repo deleted list'
            : `rdc repo deleted list --machine ${disk.machine}`,
        },
        ...(isAiAsking() ? [] : [anyway]),
      ],
    },
  });
}

/** Another record, live or archived, that holds the same disk key: its ref, or undefined. */
async function otherKeyHolder(
  record: ArchivedRepository,
  archive: readonly ArchivedRepository[]
): Promise<string | undefined> {
  if (!record.credential) return undefined;
  const live = (await configService.listRepositories()).find(
    (r) => r.config.credential === record.credential
  );
  if (live) return live.name;
  const archived = archive.find(
    (r) => r.repositoryGuid !== record.repositoryGuid && r.credential === record.credential
  );
  return archived ? shortArchived(archived) : undefined;
}

/** The question before one record goes, and what a person has to type for it, where a yes is not enough. */
interface PurgeQuestion {
  text: string;
  typed?: string;
  /** A person or a check cleans up after a test: `--yes` answers, though the storage has backups. */
  yesIsEnough?: boolean;
}

/**
 * The disk key is the only thing that opens a backup, and nobody can make it again. So the storage is asked before the last holder of a key
 * goes. With a backup there, or without an answer, the name has to be typed.
 */
async function purgeOneQuestion(
  record: ArchivedRepository,
  archive: readonly ArchivedRepository[],
  isTest: boolean
): Promise<PurgeQuestion> {
  const name = shortArchived(record);
  const about = {
    name,
    guid: record.repositoryGuid,
    deletedAt: record.deletedAt.slice(0, 10),
  };
  if (!record.credential)
    return { text: t('commands.repo.admin.archive.purge.confirmNoKey', about) };
  const holder = await otherKeyHolder(record, archive);
  if (holder) {
    return { text: t('commands.repo.admin.archive.purge.confirmKeyHeld', { ...about, holder }) };
  }
  const backups = await storedBackupsOf(record);
  switch (backups.is) {
    case 'none':
      return { text: t('commands.repo.admin.archive.purge.confirmNone', about) };
    case 'stored':
      return {
        text: t('commands.repo.admin.archive.purge.confirmStored', {
          ...about,
          newest: backups.newest,
        }),
        typed: name,
        yesIsEnough: isTest,
      };
    case 'unknown':
      return {
        text: t('commands.repo.admin.archive.purge.confirmUnknown', {
          ...about,
          reason: backups.reason,
        }),
        typed: name,
      };
  }
}

/** Whether a person typed the name. An AI cannot, at no terminal. */
async function typesName(question: string, name: string, saidYes: boolean): Promise<boolean> {
  if (isAiAsking()) throw purgeRefusal(`rdc repo admin archive purge ${name}`);
  if (saidYes) outputService.report(t('commands.repo.admin.archive.purge.yesNotEnoughOne'));
  const { askTyped } = await import('../utils/prompt.js');
  return (await askTyped(question)) === name;
}

async function confirmed(
  { text, typed, yesIsEnough }: PurgeQuestion,
  { yes = false, keptDisks = false }: ArchivePurgeOptions
): Promise<boolean> {
  if (yes && (typed === undefined || yesIsEnough)) return true;
  const question = withKeptDisks(text, keptDisks);
  const { askConfirm } = await import('../utils/prompt.js');
  const goes =
    typed === undefined ? await askConfirm(question) : await typesName(question, typed, yes);
  if (!goes) outputService.info(t('status.cancelled'));
  return goes;
}

/** The records of the one archived repository `ref` names, one for each machine that keeps a disk of it; none or several are refused before anything is asked. */
function selectOne(
  ref: string,
  archive: readonly ArchivedRepository[]
): [ArchivedRepository, ...ArchivedRepository[]] {
  const matches = findArchivedRepositories(archive, ref);
  const guids = new Set(matches.map((r) => r.repositoryGuid.toLowerCase()));
  if (guids.size === 0) {
    throw notFound(t('commands.repo.admin.archive.purge.notFound', { ref }));
  }
  if (guids.size > 1) {
    const list = matches
      .map((r) => `  ${r.repositoryGuid}  ${shortArchived(r)}  ${r.deletedAt}`)
      .join('\n');
    throw ambiguous(
      t('commands.repo.admin.archive.purge.ambiguous', { ref, count: guids.size, list })
    );
  }
  return [matches[0], ...matches.slice(1)];
}

async function purgeOne(ref: string, options: ArchivePurgeOptions): Promise<void> {
  const archive = await configService.listArchivedRepositories();
  const records = selectOne(ref, archive);
  const [record] = records;
  const areTests = await Promise.all(records.map(isTestRecord));
  if (options.keptDisks || areTests.includes(false)) {
    assertPersonPurges(`rdc repo admin archive purge ${ref}`);
  }
  if (!options.keptDisks) await assertNotKept(records);
  const question = await purgeOneQuestion(record, archive, !areTests.includes(false));
  if (!(await confirmed(question, options))) return;
  await configService.purgeArchivedRepositories(records);
  outputService.success(
    t('commands.repo.admin.archive.purge.success', {
      name: shortArchived(record),
      guid: record.repositoryGuid,
    })
  );
}

async function purgeAll(options: ArchivePurgeOptions): Promise<void> {
  const archive = await configService.listArchivedRepositories();
  if (archive.length === 0) {
    outputService.info(t('commands.repo.admin.archive.purge.noArchived'));
    return;
  }
  const going = options.keptDisks ? archive : await passOverKept(archive);
  if (going.length === 0) return;
  if (!(await confirmPurgeAll(going, options))) return;
  // Only the records the question counted: one archived meanwhile stays.
  const count = await configService.purgeArchivedRepositories(going);
  outputService.success(t('commands.repo.admin.archive.purge.successAll', { count }));
}

export async function handleArchivePurge(
  ref: string | undefined,
  options: ArchivePurgeOptions
): Promise<void> {
  if (options.all) assertPersonPurgesAll();
  if (ref && options.all) {
    throw new ValidationError(t('commands.repo.admin.archive.purge.refAndAll'));
  }
  if (ref) return await purgeOne(ref, options);
  if (options.all) return await purgeAll(options);
  throw new ValidationError(t('commands.repo.admin.archive.purge.needsRef'));
}
