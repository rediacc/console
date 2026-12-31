import type { RepoLineageRecord } from '@rediacc/shared/policy';
import type { Command } from 'commander';
import { t } from '../../i18n/index.js';
import {
  listSSHConfigEntries,
  removePersistedKeys,
  removeSSHConfigEntry,
} from '../../remote/vscode/index.js';
import { configService } from '../../services/config/config-resources.js';
import { outputService } from '../../services/core/output.js';
import { setExitCode } from '../../services/core/request-context.js';
import { pendingExitCode, runCommandJob } from '../../services/jobs/command-job.js';
import { requireStepOutput } from '../../services/jobs/step-output.js';
import { bindStepHandler, planStep } from '../../services/jobs/steps.js';
import { deleteJudgedImage } from '../../services/repo/orphan-repos.js';
import {
  buildPruneReport,
  machineClock,
  type PruneAnalysis,
  type PruneReport,
} from '../../services/repo/prune.js';
import { getOutputFormat, handleError, ValidationError } from '../../utils/errors.js';
import { renderLocalExecutionFailure } from '../../utils/local-execution-failures.js';
import { assertMachineExists } from '../_validate.js';
import {
  buildPrunePreviewRows,
  countPrunedResources,
  parseDatastorePruneOutput,
} from '../datastore-prune-parser.js';
import { failureFor } from '../repo-delete-week.js';
import { prunePushBases } from './prune-push-bases.js';
import {
  type Covered,
  mayPrune,
  type PruneForms as PruneOptions,
  splitPrunePhases,
} from './prune-question.js';

/** What the phases found, folded into one document for the non-table output formats. */
interface PruneOutcome {
  datastore?: unknown;
  units?: unknown;
  report: PruneReport;
  failed: boolean;
  /** What the yes covers; undefined when nobody was asked. */
  covered?: Covered;
}

/** Table output renders as each phase runs; any other format is printed once, at the end. */
function isTableOutput(): boolean {
  return getOutputFormat() === 'table';
}

/** What the last rendered job found, for the orphaned-repos and prune-unknown forms that print one document after their client-side phases. */
let renderedPhases: { datastore?: unknown; units?: unknown } = {};

/** Render both phases of a finished `machine_prune` job: the datastore result (a preview table on dry-run) and the unit report. */
function renderPrunePhases(output: string | undefined, dryRun: boolean): void {
  renderedPhases = {};
  const text = requireStepOutput(output, 'machine prune');
  if (text === undefined) return;
  const phases = splitPrunePhases(text);
  // renet prints the datastore phase as a JSON document even when nothing is prunable, so a blank phase is a lost read.
  // The units phase is text and may legitimately print nothing, so it is not judged.
  if (requireStepOutput(phases.datastore, 'machine prune datastore phase') === undefined) return;
  try {
    const parsed = parseDatastorePruneOutput(phases.datastore);
    renderedPhases.datastore = parsed;
    renderPruneOutcome(parsed, dryRun);
  } catch {
    // Report passthrough, not a parse: an older renet that ignores --output json prints text.
    renderedPhases.datastore = phases.datastore;
    if (phases.datastore && isTableOutput()) outputService.print(phases.datastore);
    outputService.success(t('commands.machine.prune.datastoreCompleted'));
  }
  renderedPhases.units = phases.units;
  if (phases.units && isTableOutput()) outputService.print(phases.units);
  outputService.success(t('commands.machine.prune.unitsCompleted'));
}

/** Render the parsed prune payload: a preview table (dry-run) or a removed-count
 * summary (real run) in table mode; the raw structured object in JSON mode. */
function renderPruneOutcome(parsed: Record<string, unknown>, dryRun: boolean): void {
  if (!isTableOutput()) return;
  if (dryRun) {
    const rows = buildPrunePreviewRows(parsed);
    if (rows.length === 0) {
      outputService.success(t('commands.machine.prune.previewEmpty'));
      return;
    }
    outputService.print(rows, 'table');
    outputService.info(t('commands.machine.prune.dryRunHint', { count: rows.length }));
    return;
  }
  const pruned = countPrunedResources(parsed);
  outputService.success(
    pruned === 0
      ? t('commands.machine.prune.previewEmpty')
      : t('commands.machine.prune.datastorePrunedSummary', { count: pruned })
  );
}

/**
 * Delete a list of orphaned repo GUIDs from a machine, returning how many renet deleted.
 *
 * Each `repository_delete` is its own SSH session today, `localExecutorService`
 * has no sticky connection, and each is judged again first (`deleteJudgedImage`), but `quietSpinners: true` on calls 2..N hides
 * the visible "Config loaded / Connected / Renet provisioned / Machine
 * verified" ladder so the output is one summary line per GUID instead of
 * five. The actual work is unchanged; only the user-facing repetition goes
 * away. (Real per-call wins would require batching `repository_delete` like
 * we did `backup_delete`, see TODO.)
 */
async function deleteOrphanedItems(
  orphaned: { name: string }[],
  machineName: string,
  options: PruneOptions,
  report: PruneReport,
  keepForks = false
): Promise<number> {
  let firstCall = true;
  let deleted = 0;
  const { force, graceDays, forceDeleteMounted, debug } = options;
  for (const { name: guid } of orphaned) {
    outputService.info(`Deleting ${guid.slice(0, 8)}…`);
    const result = await deleteJudgedImage(
      machineName,
      guid,
      { force, graceDays, forceDeleteMounted, keepForks },
      { debug, quietSpinners: !firstCall }
    );
    firstCall = false;
    if ('skipped' in result) {
      outputService.warn(`Skipping ${guid.slice(0, 8)}…: ${result.skipped}`);
      report.skipped_repos.push({ guid, reason: result.skipped });
    } else if (result.keptUntil !== undefined) {
      report.set_aside_repos.push({ guid, until: result.keptUntil });
    } else if (result.success) {
      deleted += 1;
      report.deleted_repos.push(guid);
    } else {
      const { error } = failureFor(guid, machineName, result);
      outputService.error(`Failed to delete ${guid}: ${error}`);
      report.skipped_repos.push({ guid, reason: `delete failed: ${error}` });
      // A failed delete leaves the image on the machine, so the run must not exit 0.
      setExitCode(1);
    }
  }
  return deleted;
}

/** Remove stale VS Code SSH config entries for repos no longer in config. */
async function cleanupSshArtifacts(machineName: string): Promise<void> {
  try {
    const teamName = (await configService.applyDefaults({})).team ?? '';
    const prefix = `rediacc-${teamName ? `${teamName}-` : '-'}${machineName}-`;
    const repos = await configService.listRepositories();
    const repoNames = new Set(repos.map((r) => r.name));

    for (const entry of listSSHConfigEntries()) {
      if (!entry.startsWith(prefix)) continue;
      const repoName = entry.slice(prefix.length);
      if (repoName && !repoNames.has(repoName)) {
        removeSSHConfigEntry(entry);
        removePersistedKeys(teamName, machineName, repoName);
      }
    }
  } catch {
    /* non-fatal */
  }
}

interface MountableRepo {
  name: string;
  mounted?: boolean;
  /** The repository's Docker daemon answers its socket, with or without containers. */
  docker_running?: boolean;
}

/** A disk that the question did not name stays: the yes was not about it. */
function onlyAsked<T extends { name: string }>(
  candidates: T[],
  { report, covered }: PruneOutcome
): T[] {
  if (!covered?.disks) return candidates;
  const { disks: asked, isUnread } = covered;
  const reason = isUnread
    ? t('commands.machine.prune.notSeen')
    : t('commands.machine.prune.notAsked');
  for (const { name: guid } of candidates.filter(({ name }) => !asked.has(name))) {
    outputService.warn(`Skipping ${guid.slice(0, 8)}…: ${reason}`);
    if (!report.skipped_repos.some((r) => r.guid === guid)) {
      report.skipped_repos.push({ guid, reason });
    }
  }
  return candidates.filter(({ name }) => asked.has(name));
}

function filterMountedReposForDeletion<T extends MountableRepo>(
  candidates: T[],
  machineName: string,
  options: PruneOptions,
  report: PruneReport
): T[] {
  const mounted = candidates.filter((r) => Boolean(r.mounted) || Boolean(r.docker_running));
  if (mounted.length === 0) return candidates;
  if (options.forceDeleteMounted) {
    outputService.warn(
      `--force-delete-mounted: proceeding with ${mounted.length} mounted/running unknown repo(s)`
    );
    return candidates;
  }
  for (const m of mounted) {
    if (!report.skipped_repos.some((r) => r.guid === m.name)) {
      report.skipped_repos.push({ guid: m.name, reason: 'mounted or running' });
    }
    outputService.warn(
      `Skipping ${m.name.slice(0, 8)}…: currently mounted or running on "${machineName}". Pass --force-delete-mounted to override.`
    );
  }
  const mountedSet = new Set(mounted.map((m) => m.name));
  return candidates.filter((r) => !mountedSet.has(r.name));
}

/**
 * Phase 3 (opt-in): Delete repositories the renet `.interim/state` mirror
 * cannot classify, i.e. those that are in NO config this run can read AND
 * have no fork-marked mirror. This is a strictly narrower set
 * than `--orphaned-repos`:
 *
 *   --orphaned-repos    deletes everything not in any config (includes
 *                       forks created by other tools, even when the renet
 *                       mirror correctly identifies them as forks).
 *
 *   --prune-unknown     deletes only repos that *both* surfaces have no
 *                       opinion on. A fork without a config entry but with
 *                       `is_fork: true` in its mirror is preserved.
 *
 * Mount-safety preflight: unconditionally skip any repo that's currently
 * mounted on the machine (or has running Docker containers). The override
 * is `--force-delete-mounted`, distinct from `--force` (which controls the
 * archive grace period). No flag deletes an image another config names, and a
 * config that cannot be read refuses the run (`analyzePrune`).
 *
 * A hosted run cannot see the other configs of the machine, so it lists the
 * images this config archived itself and deletes none (`deleteJudgedImage`).
 */
async function pruneUnknownRepos(
  machineName: string,
  options: PruneOptions,
  outcome: PruneOutcome
): Promise<void> {
  const { report } = outcome;
  const { fetchMachineStatus } = await import('../../services/machine/machine-status.js');
  const { classifyRepoType } = await import('../../utils/repo-classify.js');

  outputService.info(t('commands.machine.prune.unknownStarting', { machine: machineName }));

  const listResult = await fetchMachineStatus(machineName, {
    sections: ['repositories', 'system'],
    debug: options.debug,
  });
  const repos = listResult.repositories;

  if (repos.length === 0) {
    outputService.info(t('commands.machine.prune.noReposFound'));
    return;
  }

  // A failed read must stop here: with no entries every image would look unknown.
  const configRepos = await configService.listRepositories();
  const configLookup = new Map<string, RepoLineageRecord>();
  for (const rc of configRepos) {
    configLookup.set(rc.config.repositoryGuid, rc.config);
  }

  const { orphans: unknownAll, analysis } = await judgeUnknown(
    repos.filter(
      (r) =>
        classifyRepoType({ is_fork: Boolean(r.is_fork) }, configLookup.get(r.name)) === 'unknown'
    ),
    { ...options, machine: machineName, machineNow: machineClock(listResult) }
  );
  addToReport(report, analysis);

  if (unknownAll.length === 0) {
    outputService.success(t('commands.machine.prune.noUnknownRepos'));
    return;
  }

  const deletable = onlyAsked(
    filterMountedReposForDeletion(unknownAll, machineName, options, report),
    outcome
  );

  outputService.info(
    t('commands.machine.prune.unknownFound', {
      count: unknownAll.length,
      deletable: deletable.length,
    })
  );

  for (const r of deletable) {
    outputService.info(`  ${r.name} (${r.size_human}, modified ${r.modified_human})`);
  }
  if (deletable.length > 0) {
    outputService.warn(
      t('commands.machine.prune.unknownConfigsRead', { names: analysis.configsRead.join(', ') })
    );
  }

  if (options.dryRun) {
    outputService.warn(`Dry run: ${deletable.length} unknown repo(s) would be deleted`);
    return;
  }

  if (deletable.length === 0) {
    return;
  }

  const deleted = await deleteOrphanedItems(deletable, machineName, options, report, true);
  if (deleted > 0) {
    outputService.success(t('commands.machine.prune.unknownCompleted', { count: deleted }));
  }
}

/** Fold the verdicts of one phase into the report; an image both phases judged stands once. */
function addToReport(report: PruneReport, analysis: PruneAnalysis): void {
  const known = new Set([...report.orphaned_repos, ...report.protected_repos].map((r) => r.guid));
  report.orphaned_repos.push(...analysis.orphaned.filter((r) => !known.has(r.guid)));
  report.protected_repos.push(...analysis.protected.filter((r) => !known.has(r.guid)));
}

/** Judge the unknown images against every config this run can read (`analyzePrune`), and name each one that stays. */
async function judgeUnknown<T extends { name: string }>(
  unknown: T[],
  options: PruneOptions & { machine: string; machineNow?: number }
): Promise<{ orphans: T[]; analysis: PruneAnalysis }> {
  const { analyzePrune } = await import('../../services/repo/prune.js');
  const analysis = await analyzePrune(
    unknown.map((r) => r.name),
    {
      machine: options.machine,
      force: options.force,
      graceDays: options.graceDays,
      quietUnknown: options.orphanedRepos,
      machineNow: options.machineNow,
    }
  );
  if (!options.orphanedRepos) {
    for (const kept of analysis.protected) {
      outputService.info(`  ${kept.guid.slice(0, 8)}…: ${kept.reason}`);
    }
  }
  const orphaned = new Set(analysis.orphaned.map((o) => o.guid));
  return {
    orphans: unknown.filter((r) => orphaned.has(r.name)),
    analysis,
  };
}

/** Phase 2: Prune orphaned repos not in any config. */
async function pruneOrphanedRepos(
  machineName: string,
  options: PruneOptions,
  outcome: PruneOutcome
): Promise<void> {
  const { report } = outcome;
  const { analyzePrune, printPruneAnalysis, purgeExpiredArchives } = await import(
    '../../services/repo/prune.js'
  );
  const { fetchMachineStatus } = await import('../../services/machine/machine-status.js');
  const { getRepositories } = await import(
    '@rediacc/shared/renet-contract/data/list-types.generated'
  );

  outputService.info(t('commands.machine.prune.orphanedReposStarting', { machine: machineName }));

  const listResult = await fetchMachineStatus(machineName, {
    sections: ['repositories', 'system'],
    debug: options.debug,
  });
  const deployed = getRepositories(listResult);
  const deployedGuids = deployed.map((r) => r.name);

  if (deployedGuids.length === 0) {
    outputService.info(t('commands.machine.prune.noReposFound'));
    return;
  }

  const analysis = await analyzePrune(deployedGuids, {
    machine: machineName,
    force: options.force,
    graceDays: options.graceDays,
    machineNow: machineClock(listResult),
  });
  printPruneAnalysis(analysis, Boolean(options.dryRun));
  addToReport(report, analysis);

  // The mount-safety preflight the help text promises for both deletion paths: a mounted or running orphan is skipped unless --force-delete-mounted.
  const orphanedGuids = new Set(analysis.orphaned.map((o) => o.guid));
  const deletable = onlyAsked(
    filterMountedReposForDeletion(
      deployed.filter((r) => orphanedGuids.has(r.name)),
      machineName,
      options,
      report
    ),
    outcome
  );
  if (!options.dryRun && deletable.length > 0) {
    const deleted = await deleteOrphanedItems(deletable, machineName, options, report);
    if (deleted > 0) {
      await cleanupSshArtifacts(machineName);
      outputService.success(t('commands.machine.prune.orphanedReposCompleted', { count: deleted }));
    }
  }

  // An expired record holds a disk key, and dropping it is a write.
  if (!options.dryRun && outcome.covered?.records !== false) await purgeExpiredArchives();
}

/** Fold the phases into exactly one document for json/yaml; a failed phase already printed its own error envelope. */
function printPruneOutcome(outcome: PruneOutcome): void {
  const format = getOutputFormat();
  if (format === 'table' || outcome.failed) return;
  outputService.print(buildPruneData(outcome), format);
}

/** The `data` payload of the single document: datastore, units and the orphaned-repos report; the report keys are always present (empty when that phase did not run). */
function buildPruneData(outcome: PruneOutcome): Record<string, unknown> {
  return {
    datastore: outcome.datastore ?? null,
    units: outcome.units ?? null,
    ...outcome.report,
  };
}

const emptyReport = (dryRun: boolean): PruneReport =>
  buildPruneReport({ orphaned: [], protected: [] }, dryRun);

bindStepHandler('renderPruneOutcome', ({ output, params }) => {
  renderPrunePhases(output, params.dryRun === true);
  // A plain prune prints its one document here; the orphan forms print theirs after their client-side phases.
  if (!isTableOutput() && params.orphaned !== true) {
    outputService.print(
      buildPruneData({
        failed: false,
        report: emptyReport(params.dryRun === true),
        ...renderedPhases,
      }),
      getOutputFormat()
    );
  }
  return Promise.resolve();
});

/** `7x` and `-1` are no number of days: NaN, which the action refuses. */
const parseGraceDays = (value: string): number =>
  /^\d+$/.test(value) ? Number(value) : Number.NaN;

const hasOrphanForm = (options: PruneOptions): boolean =>
  options.orphanedRepos === true || options.pruneUnknown === true;

/** Run the one `machine_prune` job. False when it did not finish successfully (still running, or failed and reported). */
async function runPruneJob(machineName: string, options: PruneOptions): Promise<boolean> {
  renderedPhases = {};
  outputService.info(t('commands.machine.prune.startingDatastore', { machine: machineName }));
  const job = await runCommandJob(
    'machine prune',
    {
      functionName: 'machine_prune',
      machineName,
      params: options.dryRun ? { dry_run: true } : {},
      debug: options.debug,
      captureOutput: true,
    },
    [
      planStep('renderPruneOutcome', {
        dryRun: Boolean(options.dryRun),
        orphaned: hasOrphanForm(options),
      }),
    ]
  );
  if (job.kind === 'pending') {
    // The deletion sets of the two orphan forms are client-side phases after the job, so they wait for a finished job.
    if (hasOrphanForm(options)) {
      outputService.warn(t('commands.machine.prune.orphanFormsNeedFinishedJob'));
    }
    const code = pendingExitCode(job);
    if (code !== undefined) setExitCode(code);
    return false;
  }
  if (!job.result.success) {
    renderLocalExecutionFailure(job.result, t('commands.machine.prune.datastoreFailed'));
    return false;
  }
  return true;
}

/** A run that broke after its first delete: say what is gone, what was left and why, and exit 1. The document is still printed. */
function reportStopped({ report }: PruneOutcome, error: unknown): void {
  const reason = error instanceof Error ? error.message : String(error);
  const settled = new Set([
    ...report.deleted_repos,
    ...report.set_aside_repos.map((r) => r.guid),
    ...report.skipped_repos.map((r) => r.guid),
  ]);
  const left = report.orphaned_repos.filter((r) => !settled.has(r.guid));
  report.skipped_repos.push(...left.map(({ guid }) => ({ guid, reason })));
  outputService.error(
    t('commands.machine.prune.stopped', {
      count: report.deleted_repos.length,
      deleted: report.deleted_repos.join(', '),
      left: left.length,
      error: reason,
    })
  );
  setExitCode(1);
}

async function handlePrune(machineName: string, options: PruneOptions): Promise<void> {
  const { goOn, covered } = await mayPrune(machineName, options);
  if (!goOn || !(await runPruneJob(machineName, options))) return;
  const outcome: PruneOutcome = {
    covered,
    failed: false,
    report: emptyReport(options.dryRun === true),
    datastore: renderedPhases.datastore,
    units: renderedPhases.units,
  };
  try {
    if (options.orphanedRepos) await pruneOrphanedRepos(machineName, options, outcome);
    if (options.pruneUnknown) await pruneUnknownRepos(machineName, options, outcome);
    outputService.success(t('commands.machine.prune.completed'));
  } catch (error) {
    // With nothing done the refusal is the whole answer, under its own exit code.
    const { deleted_repos, set_aside_repos } = outcome.report;
    if (deleted_repos.length + set_aside_repos.length === 0) throw error;
    reportStopped(outcome, error);
  }
  if (hasOrphanForm(options)) printPruneOutcome(outcome);
}

export function registerPruneCommand(machine: Command): void {
  machine
    .command('prune')
    .summary(t('commands.machine.prune.descriptionShort'))
    .description(t('commands.machine.prune.description'))
    .argument('<name>', t('options.name'))
    .option('--dry-run', t('commands.machine.prune.dryRunOption'))
    .option('--orphaned-repos', t('commands.machine.prune.orphanedReposOption'))
    .option('--prune-unknown', t('commands.machine.prune.pruneUnknownOption'))
    .option('--push-bases', t('commands.machine.prune.pushBases.option'))
    .option('--force-delete-mounted', t('commands.machine.prune.forceDeleteMountedOption'))
    .option('--force', t('options.force'))
    .option('--grace-days <days>', t('options.graceDays'), parseGraceDays)
    .option('-y, --yes', t('options.yes'))
    .option('--debug', t('options.debug'))
    .action(async (machineName: string, options: PruneOptions) => {
      try {
        if (options.graceDays !== undefined && !(options.graceDays >= 0)) {
          throw new ValidationError(t('commands.machine.prune.badGraceDays'));
        }
        await assertMachineExists(machineName);
        await (options.pushBases ? prunePushBases : handlePrune)(machineName, options);
      } catch (error) {
        handleError(error);
      }
    });
}
