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
import type { BackupRunRecord } from '../services/backup/backup-runs-state.js';
import { configService } from '../services/config/config-resources.js';
import {
  archiveKeyOf,
  findArchivedRepositories,
} from '../services/config/config-resources-archive.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext } from '../services/core/request-context.js';
import { findKeptDisks, type KeptDisk } from '../services/repo/kept-disks.js';
import { ERROR_CODES } from '../types/errors.js';
import type { ArchivedRepository } from '../types/index.js';
import { isAgentEnvironment } from '../utils/agent-guard.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { ambiguous, CliExitError, notFound, stateMismatch } from '../utils/cli-exit-error.js';
import { ValidationError } from '../utils/errors.js';
import { isOpsVmAddress, isOpsVmMachine, isOpsVmPlacement } from '../utils/ops-vm.js';
import { machineWords } from './repo-delete-week.js';

export interface ArchivePurgeOptions {
  all?: boolean;
  /** A person gives up the disks that machines still keep, or that nobody could be asked about. */
  keptDisks?: boolean;
  yes?: boolean;
}

/** `name` for an original, `name:tag` for a fork. */
function archivedRef(record: ArchivedRepository): string {
  return record.tag && record.tag !== 'latest' ? `${record.name}:${record.tag}` : record.name;
}

/** The refusal of a purge no person has confirmed, naming the command a person runs instead. */
export function purgeRefusal(command: string): CliExitError {
  return new CliExitError(
    ERROR_CODES.PERMISSION_DENIED,
    t('commands.repo.admin.archive.purge.agentRefused', { command }),
    { details: ['AGENT_BLOCKED'] }
  );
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
  throw new CliExitError(
    ERROR_CODES.PERMISSION_DENIED,
    t('commands.repo.admin.archive.purge.allForPerson'),
    { details: ['AGENT_BLOCKED'] }
  );
}

/** Whether an account server runs on this computer or in the network of the ops VMs, so neither production nor the bench. */
function isTestServer(server: string | undefined): boolean {
  if (server === undefined || !URL.canParse(server)) return false;
  const { hostname } = new URL(server);
  return LOOPBACK.has(hostname) || isOpsVmAddress(hostname);
}
const LOOPBACK: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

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

/**
 * Ask a person before many records go: each is listed by name and GUID, the last holder of a disk key is marked, and the
 * number has to be typed. `--yes` answers only when no last key is among them.
 */
export async function confirmPurgeAll(
  going: readonly ArchivedRepository[],
  options: Pick<ArchivePurgeOptions, 'yes' | 'keptDisks'>
): Promise<boolean> {
  const last = await lastKeyHolders(going);
  for (const record of going) {
    const about = {
      name: archivedRef(record),
      guid: record.repositoryGuid,
      deletedAt: record.deletedAt.slice(0, 10),
    };
    // A report, since the number that is asked for below makes sense only with this list, also with --quiet.
    outputService.report(
      last.has(record)
        ? t('commands.repo.admin.archive.purge.listedLastKey', about)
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
  const about = { name: archivedRef(record), guid: record.repositoryGuid, machine };
  if (isUnasked && reason !== undefined) {
    return t('commands.repo.admin.archive.purge.keptUnasked', { ...about, reason });
  }
  if (lives && record.asideLeft !== undefined) {
    return t('commands.repo.admin.archive.purge.neverAside', about);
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
  return archived ? archivedRef(archived) : undefined;
}

/** The recorded outcomes that mean a backup of the repository exists; a restore names the copy it made, not a backup of it. */
const BACKUP_PROOFS: ReadonlySet<string> = new Set([
  'snapshot stored',
  'backup ok',
  'verify verified',
]);

/**
 * When this config last recorded a good backup of the record's repository, or undefined. The runs are keyed by name, so
 * a run after the deletion belongs to a later repository of that name and says nothing about this one.
 */
async function recordedBackupAt(record: ArchivedRepository): Promise<string | undefined> {
  const runs = (await configService.getCurrent())?.state?.backupRuns as
    | Record<string, BackupRunRecord>
    | undefined;
  const run = runs?.[archivedRef(record)] ?? runs?.[`${record.name}:${record.tag}`];
  if (!run || !BACKUP_PROOFS.has(`${run.kind} ${run.status}`)) return undefined;
  if (run.lastRunAt > record.deletedAt) return undefined;
  return run.lastRunAt.slice(0, 10);
}

/** The question before one record goes: which one, and what is lost with its disk key. */
async function purgeOneQuestion(
  record: ArchivedRepository,
  archive: readonly ArchivedRepository[]
): Promise<string> {
  const about = {
    name: archivedRef(record),
    guid: record.repositoryGuid,
    deletedAt: record.deletedAt.slice(0, 10),
  };
  const holder = await otherKeyHolder(record, archive);
  if (holder) return t('commands.repo.admin.archive.purge.confirmKeyHeld', { ...about, holder });
  const backupAt = await recordedBackupAt(record);
  return backupAt
    ? t('commands.repo.admin.archive.purge.confirmBackup', { ...about, backupAt })
    : t('commands.repo.admin.archive.purge.confirmUnknown', about);
}

async function confirmed(question: string, options: ArchivePurgeOptions): Promise<boolean> {
  if (options.yes) return true;
  const { askConfirm } = await import('../utils/prompt.js');
  if (await askConfirm(question)) return true;
  outputService.info(t('status.cancelled'));
  return false;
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
      .map((r) => `  ${r.repositoryGuid}  ${archivedRef(r)}  ${r.deletedAt}`)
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
  const question = await purgeOneQuestion(record, archive);
  if (!(await confirmed(withKeptDisks(question, options.keptDisks === true), options))) return;
  await configService.purgeArchivedRepositories(records);
  outputService.success(
    t('commands.repo.admin.archive.purge.success', {
      name: archivedRef(record),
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
