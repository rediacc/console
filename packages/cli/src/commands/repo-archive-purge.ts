/**
 * `repo admin archive purge [ref] [--all]`: delete archived records for good.
 *
 * An archived record holds the disk key of a deleted repository, often the only copy, and a backup opens with that key
 * alone. So a purge deletes exactly the record it was given, `--all` is the only way to delete more than one, the
 * question says what is lost, and an agent is refused whatever flags it passes: only a person may destroy a key.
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
import { ERROR_CODES } from '../types/errors.js';
import type { ArchivedRepository } from '../types/index.js';
import { isAgentEnvironment } from '../utils/agent-guard.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { ambiguous, CliExitError, notFound } from '../utils/cli-exit-error.js';
import { ValidationError } from '../utils/errors.js';

export interface ArchivePurgeOptions {
  all?: boolean;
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
  options: Pick<ArchivePurgeOptions, 'yes'>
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
  if ((await askTyped(question)) === String(count)) return true;
  outputService.info(t('status.cancelled'));
  return false;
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

/** The one archived repository `ref` names; none or several are refused before anything is asked. */
function selectOne(ref: string, archive: readonly ArchivedRepository[]): ArchivedRepository {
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
  return matches[0];
}

async function purgeOne(ref: string, options: ArchivePurgeOptions): Promise<void> {
  const archive = await configService.listArchivedRepositories();
  const record = selectOne(ref, archive);
  if (!(await confirmed(await purgeOneQuestion(record, archive), options))) return;
  const same = archive.filter((r) => r.repositoryGuid === record.repositoryGuid);
  await configService.purgeArchivedRepositories(same);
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
  if (!(await confirmPurgeAll(archive, options))) return;
  // Only the records the question counted: one archived meanwhile stays.
  const count = await configService.purgeArchivedRepositories(archive);
  outputService.success(t('commands.repo.admin.archive.purge.successAll', { count }));
}

export async function handleArchivePurge(
  ref: string | undefined,
  options: ArchivePurgeOptions
): Promise<void> {
  if (options.all) assertPersonPurgesAll();
  assertPersonPurges(`rdc repo admin archive purge ${ref ?? ''}`.trimEnd());
  if (ref && options.all) {
    throw new ValidationError(t('commands.repo.admin.archive.purge.refAndAll'));
  }
  if (ref) return await purgeOne(ref, options);
  if (options.all) return await purgeAll(options);
  throw new ValidationError(t('commands.repo.admin.archive.purge.needsRef'));
}
