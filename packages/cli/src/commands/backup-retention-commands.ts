/**
 * `rdc backup retention` (show, set, clear, preview) and `rdc backup snapshots delete`: the
 * commands that decide what the server deletes, split out of backup-storage.ts. All of them talk
 * to the account server through `accountServerFetch` and never reach a machine.
 */

import { formatDuration, parseDurationSeconds } from '@rediacc/shared/backup/duration';
import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { accountServerFetch } from '../services/account/account-client.js';
import { fetchWithDeleteApproval } from '../services/account/delete-approval.js';
import { runAccountBackupJob } from '../services/backup/account-backup-job.js';
import { ownerOfSnapshot } from '../services/backup/backup-lines.js';
import { sayForksShare } from '../services/backup/backup-retention.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { assertAgentMayTakeBackups } from '../services/policy/lineage-owner.js';
import type { OutputFormat } from '../types/index.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { createGuidResolver, loadGuidMap } from '../utils/guid-resolver.js';
import { personIsHere } from '../utils/person-here.js';
import { resolveRepoRefLocal } from '../utils/repo-ref-local.js';
import { shellQuote } from '../utils/shell-quote.js';
import { assertNamesTheApp } from './backup-named.js';
import { lineageOf, resolveLineage } from './backup-storage-browse.js';
import { assertOneOriginal } from './one-original.js';

interface BackupRetentionPolicy {
  lineageGuid: string;
  streamId?: string | null;
  keepLast: number | null;
  keepHourly: number | null;
  keepDaily: number | null;
  keepWeekly: number | null;
  keepMonthly: number | null;
  keepYearly: number | null;
  keepWithinSeconds: number | null;
  /**
   * A change that keeps less waits out the delayed-deletion window: the knobs above stay in force
   * until `effectiveAt`. `{ clear: true }` is a waiting removal of the policy.
   */
  pendingPolicy: ({ clear: true } | Record<string, number | null>) | null;
  effectiveAt: string | null;
  updatedAt: string;
}

interface BackupRetentionResponse {
  policies: BackupRetentionPolicy[];
}

type RetentionPolicySource = 'stream' | 'declared' | 'plan' | 'default' | 'orphan';

type RetentionKnobs = Omit<
  BackupRetentionPolicy,
  'lineageGuid' | 'streamId' | 'updatedAt' | 'pendingPolicy' | 'effectiveAt' | 'keepWithinSeconds'
> & { keepWithinSeconds?: number | null };

/** The result of the `retention-preview` job, the dry run of the next sweep. */
interface BackupRetentionPreview {
  lineageGuid: string;
  policySource: RetentionPolicySource;
  streams: { streamId: string; policySource: RetentionPolicySource; policy: RetentionKnobs }[];
  deleted: { snapshotId: string; streamId: string; createdAt: string }[];
  /** Every kept snapshot, with why it stays (`within`, `hourly`, `floor`, `verified`, `proven`, ...). */
  kept?: { snapshotId: string; streamId: string; createdAt: string; reasons: string[] }[];
  keptSnapshots: number;
  freedBytes: number | null;
  freedChunks: number | null;
}

/** The label an operator reads for where an effective policy came from. */
function sourceLabel(source: RetentionPolicySource): string {
  switch (source) {
    case 'stream':
      return t('commands.backup.retention.source.stream');
    case 'declared':
      return t('commands.backup.retention.source.declared');
    case 'plan':
      return t('commands.backup.retention.source.plan');
    case 'orphan':
      return t('commands.backup.retention.source.orphan');
    default:
      return t('commands.backup.retention.source.default');
  }
}

const knobCells = (p: RetentionKnobs) => ({
  last: p.keepLast ?? '-',
  hourly: p.keepHourly ?? '-',
  daily: p.keepDaily ?? '-',
  weekly: p.keepWeekly ?? '-',
  monthly: p.keepMonthly ?? '-',
  yearly: p.keepYearly ?? '-',
  within: p.keepWithinSeconds ? formatDuration(p.keepWithinSeconds) : '-',
});

const KNOB_COLUMNS = [
  { key: 'last', header: 'Last', align: 'right' as const },
  { key: 'hourly', header: 'Hourly', align: 'right' as const },
  { key: 'daily', header: 'Daily', align: 'right' as const },
  { key: 'weekly', header: 'Weekly', align: 'right' as const },
  { key: 'monthly', header: 'Monthly', align: 'right' as const },
  { key: 'yearly', header: 'Yearly', align: 'right' as const },
  { key: 'within', header: 'Within', align: 'right' as const },
];

/**
 * The policy a repository is actually held to, with where it came from, read from the server's own
 * dry run so the answer is the one the sweep uses. The server works it out as a background job.
 */
async function effectivePolicy(lineage: string): Promise<BackupRetentionPreview> {
  const job = await runAccountBackupJob<{ preview: BackupRetentionPreview }>(
    '/account/api/v1/backups/retention/preview',
    { lineageGuid: lineage }
  );
  return job.preview;
}

/** The GFS knobs, in the order an operator thinks about them. */
const RETENTION_KNOBS = [
  ['keepLast', '--keep-last'],
  ['keepHourly', '--keep-hourly'],
  ['keepDaily', '--keep-daily'],
  ['keepWeekly', '--keep-weekly'],
  ['keepMonthly', '--keep-monthly'],
  ['keepYearly', '--keep-yearly'],
] as const;

/** Parse `--keep-within 24h` into seconds; a bare number or an unknown unit is refused by name. */
function keepWithinSeconds(raw: string): number {
  const seconds = parseDurationSeconds(raw);
  if (seconds === undefined) {
    throw new ValidationError(t('commands.backup.retention.keepWithinInvalid', { value: raw }));
  }
  return seconds;
}

/** The effective-policy table of one repository: its source, then each stream's own. */
function renderEffectivePolicy(repoRef: string, effective: BackupRetentionPreview): void {
  outputService.info(
    t('commands.backup.retention.effective', {
      name: repoRef,
      source: sourceLabel(effective.policySource),
    })
  );
  if (effective.streams.length === 0) return;
  const rows = effective.streams.map((s) => ({
    stream: s.streamId,
    source: sourceLabel(s.policySource),
    ...knobCells(s.policy),
  }));
  const columns = [
    { key: 'stream', header: 'Stream' },
    { key: 'source', header: 'Source' },
    ...KNOB_COLUMNS,
  ];
  outputService.print(outputService.format(rows, getOutputFormat(), columns));
}

/**
 * Why the kept snapshots stay, counted per reason: a snapshot kept for two reasons counts under
 * both, so the counts name the rules at work and do not sum to the kept total.
 */
function reportKeptReasons(preview: BackupRetentionPreview): void {
  const counts = new Map<string, number>();
  for (const row of preview.kept ?? []) {
    for (const reason of row.reasons) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  if (counts.size === 0) return;
  const summary = [...counts.entries()].map(([reason, n]) => `${reason} ${n}`).join(', ');
  outputService.info(t('commands.backup.retention.preview.reasons', { reasons: summary }));
}

/** `YYYY-MM-DD HH:MM` (UTC) of an ISO instant, the way the other listings print a time. */
function clock(iso: string): string {
  return iso.replace('T', ' ').slice(0, 16);
}

/**
 * Say when a waiting change takes effect. The knobs the server echoes are the ones IN FORCE: a
 * change that keeps less waits out the delayed-deletion window, and an echo read as "what was
 * just set" would claim a protection the server has not yet reduced.
 */
function warnPending(name: string, policies: BackupRetentionPolicy[]): void {
  for (const policy of policies) {
    if (!policy.pendingPolicy || !policy.effectiveAt) continue;
    const key =
      'clear' in policy.pendingPolicy
        ? 'commands.backup.retention.pendingClear'
        : 'commands.backup.retention.set.pending';
    outputService.warn(t(key, { name, when: clock(policy.effectiveAt) }));
  }
}

/** `backup retention preview <repo>`, what the next sweep deletes and the bytes it frees. */
function registerRetentionPreview(retention: Command): void {
  retention
    .command('preview')
    .argument('<repo-ref>', t('options.repoRef'))
    .summary(t('commands.backup.retention.preview.descriptionShort'))
    .description(t('commands.backup.retention.preview.description'))
    .action(async (repoRef: string) => {
      try {
        const preview = await effectivePolicy(await resolveLineage(repoRef));
        const format = getOutputFormat();
        if (format !== 'table') {
          outputService.print(preview, format);
          return;
        }
        reportKeptReasons(preview);
        if (preview.deleted.length === 0) {
          outputService.info(t('commands.backup.retention.preview.nothing', { name: repoRef }));
          return;
        }
        const { formatSizeBytes } = await import('@rediacc/shared/renet-contract');
        outputService.info(
          t('commands.backup.retention.preview.summary', {
            name: repoRef,
            count: preview.deleted.length,
            kept: preview.keptSnapshots,
            bytes: preview.freedBytes === null ? '?' : formatSizeBytes(preview.freedBytes),
          })
        );
        const rows = preview.deleted.map((d) => ({
          snapshot: d.snapshotId,
          stream: d.streamId,
          created: d.createdAt.replace('T', ' ').replace(/\..*$/, ''),
        }));
        const columns = [
          { key: 'snapshot', header: 'Snapshot' },
          { key: 'stream', header: 'Stream' },
          { key: 'created', header: 'Created' },
        ];
        outputService.print(outputService.format(rows, format, columns));
      } catch (error) {
        handleError(error);
      }
    });
}

/**
 * `backup snapshots delete <repo-ref> <snapshot-id>`, the manual delete (the same prune the sweep
 * uses). The id must belong to the named repository's history, so a mistyped id from another
 * repository is refused here instead of deleting a snapshot the operator did not mean.
 */
export function registerBackupSnapshots(backup: Command): void {
  const snapshots = backup
    .command('snapshots')
    .description(t('commands.backup.snapshots.description'));
  snapshots
    .command('delete')
    .argument('<repo-ref>', t('options.repoRef'))
    .argument('<snapshot-id>', t('commands.backup.snapshots.snapshotIdArgument'))
    .summary(t('commands.backup.snapshots.delete.descriptionShort'))
    .description(t('commands.backup.snapshots.delete.description'))
    .action(async (repoRef: string, snapshotId: string) => {
      try {
        await runSnapshotDelete(repoRef, snapshotId);
      } catch (error) {
        handleError(error);
      }
    });
}

/** Refuse an id that is not of this very repository: its lineage also has its forks, and apps that were restored from it. */
async function assertSnapshotOfRepo(repoRef: string, snapshotId: string): Promise<void> {
  await assertNamesTheApp(repoRef, { deletes: snapshotId });
  const { repoKey } = await resolveRepoRefLocal(repoRef);
  const repo = await configService.getRepository(repoKey);
  if (!repo) throw new ValidationError(`Repository "${repoKey}" not found in this config.`);
  const named = { lineage: lineageOf(repo), guid: repo.repositoryGuid };
  const owner = await ownerOfSnapshot(named, snapshotId);
  if (owner === 'own') return;
  if (owner === 'none') {
    throw new ValidationError(
      t('commands.backup.snapshots.delete.notInRepo', { snapshot: snapshotId, name: repoRef })
    );
  }
  const whose =
    owner.text === undefined
      ? `The account does not say whose backup ${snapshotId} is`
      : `${snapshotId} is a backup of ${owner.text}, and not of "${repoKey}"`;
  if (owner.key !== undefined) {
    const instead = `If that one is meant, use its name: ${owner.key}`;
    throw new ValidationError(`${whose}. Nothing was deleted. ${instead}`);
  }
  await confirmById(whose, snapshotId);
}

/** No name in the config leads to it, so the id has to do, and it has to come from a person. */
async function confirmById(whose: string, snapshotId: string): Promise<void> {
  if (!personIsHere()) {
    throw new ValidationError(
      `${whose}. Nothing was deleted. No name in this config leads to it, so a person has to run this at a terminal, and types the id once more`
    );
  }
  const { askInput } = await import('../utils/prompt.js');
  const typed = await askInput(
    `${whose}. It may be in use by somebody with another config. To delete it, type its id:`,
    /[\s\S]*/
  );
  if (typed !== snapshotId)
    throw new ValidationError(`That is not the id ${snapshotId}. Nothing was deleted.`);
}

async function runSnapshotDelete(repoRef: string, snapshotId: string): Promise<void> {
  await assertSnapshotOfRepo(repoRef, snapshotId);
  // An agent gets here only with a backup of this very repository, also an early one that lies with those of its source.
  await assertAgentMayTakeBackups(await resolveLineage(repoRef));
  const result = await fetchWithDeleteApproval<{
    deleted: string[];
    delayed?: boolean;
    deleteAfter?: string;
  }>(`/account/api/v1/backups/snapshots/${encodeURIComponent(snapshotId)}`, { method: 'DELETE' });
  const format = getOutputFormat();
  if (format !== 'table') {
    outputService.print(result, format);
    return;
  }
  // A delayed-deletion window answers 202 with nothing deleted: the snapshot still restores, and `undelete` cancels the hold until it is due.
  if (result.delayed) {
    outputService.warn(
      t('commands.backup.snapshots.delete.delayed', {
        name: repoRef,
        snapshot: snapshotId,
        when: result.deleteAfter ? clock(result.deleteAfter) : '-',
      })
    );
    return;
  }
  outputService.success(
    t('commands.backup.snapshots.delete.success', {
      name: repoRef,
      count: result.deleted.length,
      snapshot: snapshotId,
    })
  );
}

/** The policy table for every lineage that has one, repos resolved to names. */
async function printPolicyTable(
  result: BackupRetentionResponse,
  format: OutputFormat
): Promise<void> {
  if (result.policies.length === 0) {
    outputService.print(t('commands.backup.retention.empty'));
    return;
  }
  const resolve = createGuidResolver(await loadGuidMap());
  const rows = result.policies.map((p) => ({
    repo: resolve(p.lineageGuid),
    stream: p.streamId ?? '-',
    ...knobCells(p),
  }));
  const columns = [
    { key: 'repo', header: 'Repo' },
    { key: 'stream', header: 'Stream' },
    ...KNOB_COLUMNS,
  ];
  outputService.print(outputService.format(rows, format, columns));
}

async function runRetentionShow(repoRef: string | undefined): Promise<void> {
  const lineage = repoRef ? await resolveLineage(repoRef) : undefined;
  const query = lineage ? `?lineage=${encodeURIComponent(lineage)}` : '';
  const result = await accountServerFetch<BackupRetentionResponse>(
    `/account/api/v1/backups/retention${query}`
  );
  // A named repo also shows the policy in force and its source (repo override, strategy-declared, plan default, server default).
  const effective = lineage ? await effectivePolicy(lineage) : undefined;
  const format = getOutputFormat();
  if (format !== 'table') {
    outputService.print(effective ? { ...result, effective } : result, format);
  } else if (effective) {
    renderEffectivePolicy(repoRef ?? '', effective);
  } else {
    await printPolicyTable(result, format);
  }
}

/** The PUT body for `retention set`, and how many knobs it declares. Refuses a non-integer knob and an empty set. */
function retentionSetBody(
  lineageGuid: string,
  options: Record<string, string | undefined>
): { body: Record<string, unknown>; declared: number } {
  const body: Record<string, unknown> = { lineageGuid };
  if (options.stream) body.streamId = options.stream;
  let declared = 0;
  for (const [field, flag] of RETENTION_KNOBS) {
    const raw = options[field];
    if (raw === undefined) continue;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0) {
      throw new ValidationError(
        t('commands.backup.retention.knobNotAnInteger', { flag, value: raw })
      );
    }
    body[field] = n;
    declared++;
  }
  if (options.keepWithin !== undefined) {
    body.keepWithinSeconds = keepWithinSeconds(options.keepWithin);
    declared++;
  }
  // EVERY knob is replaced, never merged, the server says so at routes/backups.ts:167. So an empty set would silently clear the policy while reading like a no-op. Refuse instead.
  if (declared === 0) {
    throw new ValidationError(t('commands.backup.retention.noKnobs'));
  }
  return { body, declared };
}

/** The options of a `retention set` or `clear` as they were typed, for the same command with another name. */
function typedOptions(options: Record<string, string | undefined>): string {
  return [...RETENTION_KNOBS, ['keepWithin', '--keep-within'], ['stream', '--stream']]
    .flatMap(([field, flag]) => {
      const value = options[field];
      return value === undefined
        ? []
        : [` ${flag} ${/^[\w:.-]+$/.test(value) ? value : shellQuote(value)}`];
    })
    .join('');
}

/**
 * `backup retention [repo-ref]`, show the policy the SERVER is enforcing.
 *
 * Read back from the server rather than printed from the local config on
 * purpose: what is displayed is then always what is enforced. A policy shown
 * from config would be a statement of intent that a failed push could make a
 * lie, and this is the surface that decides what gets DELETED.
 */
export function registerBackupRetention(backup: Command): void {
  const retention = backup
    .command('retention')
    .argument('[repo-ref]', t('options.repoRef'))
    .summary(t('commands.backup.retention.descriptionShort'))
    .description(t('commands.backup.retention.description'))
    .action(async (repoRef: string | undefined) => {
      try {
        await runRetentionShow(repoRef);
      } catch (error) {
        handleError(error);
      }
    });

  registerRetentionPreview(retention);

  retention
    .command('set')
    .argument('<repo-ref>', t('options.repoRef'))
    .summary(t('commands.backup.retention.set.descriptionShort'))
    .description(t('commands.backup.retention.set.description'))
    .option('--keep-last <n>', t('commands.backup.retention.optionKeepLast'))
    .option('--keep-hourly <n>', t('commands.backup.retention.optionKeepHourly'))
    .option('--keep-daily <n>', t('commands.backup.retention.optionKeepDaily'))
    .option('--keep-weekly <n>', t('commands.backup.retention.optionKeepWeekly'))
    .option('--keep-monthly <n>', t('commands.backup.retention.optionKeepMonthly'))
    .option('--keep-yearly <n>', t('commands.backup.retention.optionKeepYearly'))
    .option('--keep-within <duration>', t('commands.backup.retention.optionKeepWithin'))
    .option('--stream <id>', t('commands.backup.retention.optionStream'))
    .action(async (repoRef: string, options: Record<string, string | undefined>) => {
      try {
        const { body, declared } = retentionSetBody(await resolveLineage(repoRef), options);
        await assertAgentMayTakeBackups(String(body.lineageGuid));
        await assertOneOriginal(
          repoRef,
          (key) => `rdc backup retention set ${key}${typedOptions(options)}`
        );
        const result = await fetchWithDeleteApproval<BackupRetentionResponse>(
          '/account/api/v1/backups/retention',
          { method: 'PUT', body }
        );
        outputService.success(
          t('commands.backup.retention.set.success', { name: repoRef, count: String(declared) })
        );
        if (!options.stream) {
          sayForksShare([String(body.lineageGuid)], await configService.getCurrent());
        }
        const format = getOutputFormat();
        if (format !== 'table') {
          outputService.print(result, format);
          return;
        }
        // The echo is the policy in force, which differs from the request while a change waits.
        if (result.policies.length > 0) await printPolicyTable(result, format);
        warnPending(repoRef, result.policies);
      } catch (error) {
        handleError(error);
      }
    });

  retention
    .command('clear')
    .argument('<repo-ref>', t('options.repoRef'))
    .summary(t('commands.backup.retention.clear.descriptionShort'))
    .description(t('commands.backup.retention.clear.description'))
    .option('--stream <id>', t('commands.backup.retention.optionStream'))
    .action(async (repoRef: string, options: { stream?: string }) => {
      try {
        const lineage = await resolveLineage(repoRef);
        await assertAgentMayTakeBackups(lineage);
        const typed = typedOptions({ stream: options.stream });
        await assertOneOriginal(repoRef, (key) => `rdc backup retention clear ${key}${typed}`);
        const streamQuery = options.stream ? `&stream=${encodeURIComponent(options.stream)}` : '';
        const result = await fetchWithDeleteApproval<BackupRetentionResponse>(
          `/account/api/v1/backups/retention?lineage=${encodeURIComponent(lineage)}${streamQuery}`,
          { method: 'DELETE' }
        );
        // Under a delayed-deletion window the removal waits: the row is still there, marked, and the policy in force keeps applying until then.
        const waiting = result.policies.filter(
          (p) =>
            p.lineageGuid === lineage &&
            (p.streamId ?? null) === (options.stream ?? null) &&
            p.pendingPolicy !== null &&
            'clear' in p.pendingPolicy
        );
        if (waiting.length > 0) {
          warnPending(repoRef, waiting);
          return;
        }
        // Clearing is NOT "keep nothing": with no row the server sweeps this lineage under the plan default, else the server default (backup-gc.service.ts planRetention). Say so, because "keep nothing" would be a data-loss expectation and "keep everything" a quota surprise.
        outputService.success(t('commands.backup.retention.cleared', { name: repoRef }));
      } catch (error) {
        handleError(error);
      }
    });
}
