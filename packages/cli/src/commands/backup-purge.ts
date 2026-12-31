/**
 * `rdc backup purge <repo-ref>`: delete a repository's whole backup lineage from the chunk store
 * at once, keeping the repository itself. The same account call `repo delete --purge-backups`
 * makes (DELETE /backups/lineages/:guid), without the repository delete around it: no machine is
 * reached and the config record is only read.
 *
 * `rdc backup purge --lineage <guid>`: the same call for a lineage whose repository is gone from
 * the config (deleted without `--purge-backups`), named by the id `backup usage` lists. A lineage
 * a config repository still owns is refused and goes through the repo-ref form, which knows forks.
 */

import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { accountServerFetch } from '../services/account/account-client.js';
import { fetchWithDeleteApproval } from '../services/account/delete-approval.js';
import { assertHostedBackupAccount } from '../services/account/free-license.js';
import { configService } from '../services/config/config-resources.js';
import { carriesOtherLineage } from '../services/config/grand-tag.js';
import { shortArchived } from '../services/config/short-name.js';
import { outputService } from '../services/core/output.js';
import type { OutputFormat } from '../types/index.js';
import { CMD, enforceResolvedTarget } from '../utils/command-policy.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { personIsHere } from '../utils/person-here.js';
import { resolveRepoRefLocal } from '../utils/repo-ref-local.js';
import { readWindow } from './backup-immutability.js';
import { earlierOf, guestsOf, sayEarlier, warnOfGuests } from './backup-purge-others.js';
import type { BackupManifestsResponse } from './backup-storage.js';
import { lineageOf } from './backup-storage-browse.js';
import { assertOneOriginal } from './one-original.js';
import { purgeByIdCommand } from './repo-delete-backups-left.js';

/** The slice of GET /backups/usage this command reads: one lineage's stored bytes and chunks. */
interface LineageUsageRow {
  lineageGuid: string;
  storedBytes: number;
  chunkCount: number;
}

/** One round of DELETE /backups/lineages/:guid: the account deletes a bounded batch and says whether any remains. */
interface LineagePurgeResponse {
  lineageGuid: string;
  done: boolean;
  freedBytes: number;
  deletedSnapshots: number;
  deletedChunks: number;
  deletedBytes: number;
  remainingChunks?: number;
  /** Set (with HTTP 202) when a delayed-deletion window holds the purge: nothing was deleted, and it runs at `purgeAfter` unless cancelled. */
  delayed?: boolean;
  code?: string;
  purgeAfter?: string;
}

/** Guard against a server that never reports done: 200 rounds of the account's 5,000-object batch is a million objects. */
const MAX_PURGE_ROUNDS = 200;

/**
 * Repeat the account's bounded lineage delete until it reports done, printing progress per round
 * (stderr). The account's contract: a round that is not done reports freedBytes 0 and deletedSnapshots 0,
 * and the final round carries the lineage totals the ledger freed, so those two come from the final
 * round alone while chunk and byte counts are summed. A response with no `done` field (an older server,
 * one call per delete) is the final round. Rounds are idempotent, so
 * a failed run is finished by running the command again.
 *
 * A delayed answer (a delayed-deletion window above 0: HTTP 202, `delayed` true, `done` false) ends the
 * loop at once: it deleted nothing, and another round would only read the same due time, 200 times,
 * and then throw.
 */
export async function purgeLineageRounds(
  name: string,
  lineage: string,
  formatBytes: (bytes: number) => string
): Promise<LineagePurgeResponse> {
  let deletedChunks = 0;
  let deletedBytes = 0;
  for (let round = 1; round <= MAX_PURGE_ROUNDS; round++) {
    const result = await fetchWithDeleteApproval<LineagePurgeResponse>(
      `/account/api/v1/backups/lineages/${encodeURIComponent(lineage)}`,
      { method: 'DELETE' }
    );
    deletedChunks += result.deletedChunks;
    deletedBytes += result.deletedBytes;
    if (result.delayed || result.done !== false) return { ...result, deletedChunks, deletedBytes };
    outputService.info(
      t('commands.backup.purge.progress', {
        name,
        round,
        chunks: deletedChunks,
        bytes: formatBytes(deletedBytes),
      })
    );
  }
  throw new Error(t('commands.backup.purge.tooManyRounds', { name, rounds: MAX_PURGE_ROUNDS }));
}

interface PurgeOptions {
  dryRun?: boolean;
  yes?: boolean;
  cancel?: boolean;
  lineage?: string;
}

/** `YYYY-MM-DD HH:MM` (UTC) of an ISO instant. */
const minuteOf = (iso: string): string => iso.replace('T', ' ').slice(0, 16);

/** What the store holds for one lineage right now. A lineage absent from usage holds nothing. */
async function lineageFootprint(
  lineage: string
): Promise<{ storedBytes: number; chunkCount: number }> {
  const usage = await accountServerFetch<{ lineages: LineageUsageRow[] }>(
    '/account/api/v1/backups/usage'
  );
  const row = usage.lineages.find((l) => l.lineageGuid === lineage);
  return { storedBytes: row?.storedBytes ?? 0, chunkCount: row?.chunkCount ?? 0 };
}

/** The post-purge usage read: a failure after a successful DELETE is reported, never fatal. */
async function footprintAfterPurge(
  lineage: string
): Promise<{ storedBytes: number; chunkCount: number } | undefined> {
  try {
    return await lineageFootprint(lineage);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    outputService.warn(t('commands.backup.purge.usageUnavailable', { error: message }));
    return undefined;
  }
}

/** What a purge acts on: the display name (the repository, or the lineage id itself) and the lineage. */
interface PurgeTarget {
  repoKey: string;
  lineage: string;
  byLineage: boolean;
  /** Its app is not in the config, and these are, with backups in it: only a person who types the id purges it. */
  heirs?: string[];
}

/** The command that cancels a delayed purge of this target, as the operator types it. */
function cancelCommand(target: PurgeTarget): string {
  return target.byLineage
    ? `${purgeByIdCommand(target.lineage)} --cancel`
    : `rdc backup purge ${target.repoKey} --cancel`;
}

const recordOf = async (guid: string) =>
  (await configService.listRepositories()).find((r) => r.config.repositoryGuid === guid);

const appIsGone = (name: string, lineage: string): string =>
  `"${name}" is a fork, and its backups lie with those of its app, which is not in this config any more. Nothing was deleted. ` +
  `To delete all of them, those of "${name}" too, a person runs this at a terminal, and types the id once more: rdc backup purge --lineage ${lineage}`;

/**
 * A delete moves the entry of an app to the archive, and its backups stay under its id. So its name finds nothing any more, and
 * the command that does is said, to whoever may purge.
 */
async function deletedApp(repoRef: string): Promise<ValidationError | undefined> {
  const [name] = repoRef.split('@');
  const ids = (await configService.listArchivedRepositories())
    .filter((r) => !carriesOtherLineage(r) && [r.name, shortArchived(r)].includes(name))
    .map(lineageOf);
  if (ids.length === 0) return undefined;
  await enforceResolvedTarget(CMD.BACKUP_PURGE, { ref: name, onAccount: true });
  const command = [...new Set(ids)].map(purgeByIdCommand).join(', ');
  return new ValidationError(t('commands.backup.purge.deleted', { name, command }));
}

/** The config record behind the ref, read only. Unknown repos and forks are refused here, before any account call. */
async function resolvePurgeTarget(repoRef: string, options: PurgeOptions): Promise<PurgeTarget> {
  const { repoKey } = await resolveRepoRefLocal(repoRef).catch(async (error: unknown) => {
    throw (await deletedApp(repoRef)) ?? error;
  });
  const repo = await configService.getRepository(repoKey);
  if (!repo) {
    throw new ValidationError(t('commands.backup.purge.notFound', { name: repoKey }));
  }
  await enforceResolvedTarget(CMD.BACKUP_PURGE, { ref: repoKey, onAccount: true });
  const flags = `${options.cancel ? ' --cancel' : ''}${options.dryRun ? ' --dry-run' : ''}`;
  await assertOneOriginal(repoKey, (key) => `rdc backup purge ${key}${flags}`);
  // A fork's lineage is its parent's: purging it would take the parent's backups with it.
  if (repo.grandGuid && carriesOtherLineage(repo)) {
    const app = await recordOf(repo.grandGuid);
    if (!app) throw new ValidationError(appIsGone(repoKey, repo.grandGuid));
    throw new ValidationError(t('commands.backup.purge.forkRefused', { name: repoKey }));
  }
  return { repoKey, lineage: lineageOf(repo), byLineage: false };
}

/**
 * The `--lineage` target: the id itself, refused while the repository with that id is in this config
 * (its purge goes through its ref). Where only forks of it are left, a person has to type the id. It is checked against the agent policy like any
 * purge. The owner check reads this config only; the server's delayed purge window is what a
 * purge from another config falls back on. A `--cancel` skips the owner check: cancelling deletes
 * nothing, and the cancel `repo delete --purge-backups` prints must run while a fork of the
 * deleted repository still holds the lineage.
 */
async function resolveLineageTarget(lineage: string, cancel: boolean): Promise<PurgeTarget> {
  const all = cancel ? [] : await configService.listRepositories();
  const owner = all.find((r) => r.config.repositoryGuid === lineage);
  if (owner) {
    throw new ValidationError(
      t('commands.backup.purge.lineageOwned', { lineage, name: owner.name })
    );
  }
  await enforceResolvedTarget(CMD.BACKUP_PURGE, { ref: lineage, onAccount: true });
  const heirs = all.filter((r) => lineageOf(r.config) === lineage).map((r) => r.name);
  return { repoKey: lineage, lineage, byLineage: true, ...(heirs.length > 0 && { heirs }) };
}

/** Exactly one of `<repo-ref>` and `--lineage` names what is purged. */
function purgeTarget(repoRef: string | undefined, options: PurgeOptions): Promise<PurgeTarget> {
  if (Boolean(repoRef) === Boolean(options.lineage)) {
    throw new ValidationError(t('commands.backup.purge.targetRequired'));
  }
  return options.lineage
    ? resolveLineageTarget(options.lineage, Boolean(options.cancel))
    : resolvePurgeTarget(repoRef ?? '', options);
}

/** Whether the purge can be taken back, and until when. An account that does not say it stops nobody: the question says so. */
async function undoSentence(target: PurgeTarget): Promise<string> {
  try {
    const { immutableDays } = await readWindow();
    if (immutableDays === 0) return t('commands.backup.purge.undo.never');
    const when = new Date(Date.now() + immutableDays * 86_400_000).toISOString().slice(0, 10);
    return t('commands.backup.purge.undo.until', { when, cancel: cancelCommand(target) });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return t('commands.backup.purge.undo.unread', { reason });
  }
}

/** Typed-name confirmation: anything but the exact repository name (or lineage id) cancels. */
async function confirmByName(
  target: PurgeTarget,
  snapshots: number,
  bytes: string
): Promise<boolean> {
  const { askInput } = await import('../utils/prompt.js');
  const key = target.byLineage
    ? 'commands.backup.purge.confirmLineage'
    : 'commands.backup.purge.confirm';
  const undo = await undoSentence(target);
  const answer = await askInput(
    t(key, { name: target.repoKey, count: snapshots, bytes, undo }),
    /[\s\S]*/
  );
  return answer === target.repoKey;
}

/** `--yes` answers, except where only a person can. */
const isConfirmed = async (
  target: PurgeTarget,
  { yes }: PurgeOptions,
  snapshots: number,
  bytes: string
): Promise<boolean> =>
  (yes === true && !target.heirs) || (await confirmByName(target, snapshots, bytes));

/** `purge --cancel`: undo a purge a delayed-deletion window is holding. Nothing is deleted or read besides the cancel. */
async function runCancelPurge(repoKey: string, lineage: string): Promise<void> {
  assertHostedBackupAccount();
  const result = await accountServerFetch<{ lineageGuid: string; cancelled: boolean }>(
    `/account/api/v1/backups/lineages/${encodeURIComponent(lineage)}/purge/cancel`,
    { method: 'POST' }
  );
  const format = getOutputFormat();
  if (format !== 'table') {
    outputService.print(result, format);
    return;
  }
  if (result.cancelled) {
    outputService.success(t('commands.backup.purge.cancelled', { name: repoKey }));
  } else {
    outputService.info(t('commands.backup.purge.nothingWaiting', { name: repoKey }));
  }
}

/** `--dry-run`: the plan as structured output, or the one sentence of what would be purged. */
function printDryRun(
  plan: {
    repository: string;
    lineageGuid: string;
    snapshots: number;
    storedBytes: number;
    chunkCount: number;
  },
  format: OutputFormat,
  formatBytes: (bytes: number) => string
): void {
  if (format !== 'table') {
    outputService.print({ dryRun: true, ...plan }, format);
    return;
  }
  outputService.info(
    t('commands.backup.purge.dryRun', {
      name: plan.repository,
      lineage: plan.lineageGuid,
      count: plan.snapshots,
      bytes: formatBytes(plan.storedBytes),
      chunks: plan.chunkCount,
    })
  );
}

/** What a purge of the target deletes, read from the account server; says whose backups lie where before anything is asked. */
async function readPurgePlan({ repoKey, lineage }: PurgeTarget) {
  const [history, before, others, earlier] = await Promise.all([
    accountServerFetch<BackupManifestsResponse>(
      // One row is enough: `total` is the lineage's whole count and rides the first page of a named lineage.
      `/account/api/v1/backups/manifests?lineage=${encodeURIComponent(lineage)}&limit=1`
    ),
    lineageFootprint(lineage),
    guestsOf(lineage),
    earlierOf(repoKey, lineage),
  ]);
  // The listing is capped per page, so its length understates a long history; the server's count does not.
  const own = history.total ?? history.manifests.length;
  // The backups a restored app made under the name of its source go with a purge of the app.
  const snapshots = own + earlier.reduce((sum, { count }) => sum + count, 0);
  const plan = {
    repository: repoKey,
    lineageGuid: lineage,
    snapshots,
    storedBytes: before.storedBytes,
    chunkCount: before.chunkCount,
    ...(others.length > 0 && { alsoDeletes: others }),
    ...(earlier.length > 0 && { storedElsewhere: earlier }),
  };
  warnOfGuests(repoKey, others);
  sayEarlier(repoKey, earlier);
  return { plan, before };
}

/** `--yes` is no answer here: the backups of repositories go that are still in the config. */
function assertPersonPurges({ heirs }: PurgeTarget): void {
  if (!heirs) return;
  const what = `The app of this lineage is not in this config any more, and these have their backups in it: ${heirs.join(', ')}`;
  if (!personIsHere()) {
    throw new ValidationError(
      `${what}. Nothing was deleted. For that a person runs this at a terminal, without --yes, and types the id once more`
    );
  }
  outputService.warn(`${what}. Their backups are deleted too.`);
}

async function runBackupPurge(repoRef: string | undefined, options: PurgeOptions): Promise<void> {
  if (options.cancel && options.dryRun) {
    throw new ValidationError(t('commands.backup.purge.cancelExclusive'));
  }
  const target = await purgeTarget(repoRef, options);
  const { repoKey, lineage } = target;
  if (options.cancel) {
    await runCancelPurge(repoKey, lineage);
    return;
  }
  if (!options.dryRun) assertPersonPurges(target);
  // A Free License (or no login) has no hosted store to purge: say so instead of a token error.
  assertHostedBackupAccount();
  const { formatSizeBytes } = await import('@rediacc/shared/renet-contract');
  const format = getOutputFormat();

  const { plan, before } = await readPurgePlan(target);
  const { snapshots } = plan;

  if (options.dryRun) {
    printDryRun(plan, format, formatSizeBytes);
    return;
  }

  // The usage and manifests reads answer empty for an unknown lineage, but the DELETE answers 404 for one with neither: say so instead of sending a DELETE that cannot succeed.
  if (snapshots === 0 && before.storedBytes === 0 && before.chunkCount === 0) {
    outputService.info(t('commands.backup.purge.nothingStored', { name: repoKey }));
    if (format !== 'table') outputService.print({ ...plan, changed: false }, format);
    return;
  }

  if (!(await isConfirmed(target, options, snapshots, formatSizeBytes(before.storedBytes)))) {
    outputService.info(t('status.cancelled'));
    return;
  }

  const purged = await purgeLineageRounds(repoKey, lineage, formatSizeBytes);
  const cancel = cancelCommand(target);
  await reportPurged({ repoKey, lineage, plan, before, purged, format, cancel });
}

interface PurgeReport {
  repoKey: string;
  lineage: string;
  plan: Record<string, unknown>;
  before: { storedBytes: number; chunkCount: number };
  purged: LineagePurgeResponse;
  format: OutputFormat;
  /** The command that cancels a delayed purge, named in the delayed warning. */
  cancel: string;
}

/** What the operator is told once the rounds end: held (delayed), or done with the usage before and after. */
async function reportPurged(report: PurgeReport): Promise<void> {
  const { repoKey, lineage, plan, before, purged, format, cancel } = report;
  const { formatSizeBytes } = await import('@rediacc/shared/renet-contract');
  // A delayed answer deleted nothing: say when it runs and how to stop it, and skip the success line and the usage delta, which would claim bytes that are still stored and charged.
  if (purged.delayed) {
    if (format !== 'table') {
      outputService.print({ ...plan, purged }, format);
      return;
    }
    outputService.warn(
      t('commands.backup.purge.delayed', {
        name: repoKey,
        when: purged.purgeAfter ? minuteOf(purged.purgeAfter) : '-',
        cancel,
      })
    );
    return;
  }
  // The usage row before and after is the evidence for the stored chunk count.
  const after = await footprintAfterPurge(lineage);

  if (format !== 'table') {
    outputService.print({ ...plan, purged, after: after ?? null }, format);
    return;
  }
  outputService.success(
    t('commands.backup.purge.success', {
      name: repoKey,
      count: purged.deletedSnapshots,
      bytes: formatSizeBytes(purged.freedBytes),
    })
  );
  if (after) {
    outputService.info(
      t('commands.backup.purge.usageDelta', {
        beforeBytes: formatSizeBytes(before.storedBytes),
        beforeChunks: before.chunkCount,
        afterBytes: formatSizeBytes(after.storedBytes),
        afterChunks: after.chunkCount,
      })
    );
  }
}

/** Register `backup purge [repo-ref] [--lineage <guid>] [--dry-run] [-y] [--cancel]`. */
export function registerBackupPurge(backup: Command): void {
  backup
    .command('purge')
    .argument('[repo-ref]', t('options.repoRef'))
    .summary(t('commands.backup.purge.descriptionShort'))
    .description(t('commands.backup.purge.description'))
    .option('--lineage <guid>', t('commands.backup.purge.optionLineage'))
    .option('--dry-run', t('options.dryRun'))
    .option('-y, --yes', t('options.yes'))
    .option('--cancel', t('commands.backup.purge.optionCancel'))
    .action(async (repoRef: string | undefined, options: PurgeOptions) => {
      try {
        await runBackupPurge(repoRef, options);
      } catch (error) {
        handleError(error);
      }
    });
}
