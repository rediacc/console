import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import { ForensicsClient, type IncidentRecord } from '../services/forensics/client.js';
import {
  type DeclareDeps,
  type DeclareOptions,
  type DeclareRepo,
  type DeclareResult,
  declareIncident,
} from '../services/forensics/declare.js';
import {
  assertSameIncident,
  changedIncidentView,
  type ExportResult,
  exportIncident,
  incidentDetailLines,
  incidentListLines,
  incidentView,
  type RunNames,
} from '../services/forensics/incident.js';
import { childMachineSteps } from '../services/forensics/machine-steps.js';
import { type ExportedReport, exportReport } from '../services/forensics/report.js';
import { ERROR_CODES } from '../types/errors.js';
import { CliExitError } from '../utils/cli-exit-error.js';
import { getOutputFormat, handleError } from '../utils/errors.js';
import { claimOutput } from '../utils/output-target.js';

export interface IncidentDeps {
  client: ForensicsClient;
  now: () => Date;
}

const defaultDeps = (): IncidentDeps => ({ client: new ForensicsClient(), now: () => new Date() });

/** The names a command on this app can have been given, from the config: `shop` and `shop:latest`, each with its machine too. */
export async function configRunNames(repositoryGuid: string): Promise<string[]> {
  const { configService } = await import('../services/config/config-resources.js');
  const { shortName } = await import('../services/config/short-name.js');
  const { machineOf } = await import('../services/backup/backup-lines.js');
  const all = await configService.listRepositories();
  const own = all.find(({ config }) => config.repositoryGuid === repositoryGuid);
  if (!own) return [];
  const names = [...new Set([own.name, shortName(own.name)])];
  const machine = await machineOf(own.config.placement);
  return machine ? [...names, ...names.map((name) => `${name}@${machine}`)] : names;
}

/** `rdc incident status [id]`: every incident of the org, or one with its steps and deadline clocks. */
export async function runIncidentStatus(
  id: string | undefined,
  deps: IncidentDeps = defaultDeps()
): Promise<void> {
  const json = getOutputFormat() === 'json';
  if (id === undefined) {
    const incidents = await deps.client.listIncidents();
    if (json) outputService.print({ incidents }, 'json');
    else outputService.print(incidentListLines(incidents));
    return;
  }
  const incident = await deps.client.findIncident(id);
  const view = await incidentView(deps.client, incident, deps.now());
  if (json) outputService.print(view, 'json');
  else outputService.print(incidentDetailLines(view));
}

export interface ExportOptions {
  out?: string;
  stage?: string;
  format?: string;
  force?: boolean;
}

/**
 * `rdc incident export <id> --stage <stage> [--format json|stix|pdf]`: one signed report written
 * to the output directory under its report id, ready for `rdc forensics verify --report`.
 */
async function runReportExport(
  id: string,
  options: ExportOptions & { stage: string },
  deps: IncidentDeps
): Promise<ExportedReport> {
  const incident = await deps.client.findIncident(id);
  const result = await exportReport(deps.client, incident, options);
  if (getOutputFormat() === 'json') {
    outputService.print(result, 'json');
  } else {
    outputService.success(
      t('incident.reportExported', {
        stage: result.stage,
        format: result.format,
        file: result.file,
      })
    );
    outputService.info(t('incident.reportVerifyHint', { file: result.file }));
  }
  return result;
}

/**
 * `rdc incident export <id> --out <dir>`: the incident's window written to a directory with its
 * raw files, verified on the way; exit 1 when the downloaded evidence shows a gap or an edit, or when the server stopped at a
 * limit, so that the export leaves rows out. The files are written either way.
 * With `--stage` it writes a signed report instead (see `runReportExport`).
 */
export async function runIncidentExport(
  id: string,
  options: ExportOptions,
  deps: IncidentDeps = defaultDeps(),
  namesOf: RunNames = configRunNames
): Promise<void> {
  if (options.stage !== undefined) {
    await runReportExport(id, { ...options, stage: options.stage }, deps);
    return;
  }
  if (options.format !== undefined) {
    throw new CliExitError(ERROR_CODES.VALIDATION_ERROR, t('incident.formatNeedsStage'));
  }
  const incident = await deps.client.findIncident(id);
  const directory = options.out ?? `incident-${incident.id}`;
  // Evidence of two incidents in one directory proves nothing about either, so --force does not cover it.
  assertSameIncident(directory, incident.id);
  await claimOutput(directory, options);
  const result = await exportIncident(deps.client, incident, directory, deps.now(), namesOf);
  const failed = result.verification !== null && !result.verification.clean;
  if (failed || result.truncated) setExitCode(1);
  if (getOutputFormat() === 'json') {
    outputService.print(result, 'json');
  } else {
    printExport(result);
    warnOfMissing(result, incident);
  }
}

/** One line for each part of the window that the export does not hold. */
function warnOfMissing({ truncated, runsBy }: ExportResult, incident: IncidentRecord): void {
  const { scopeKind, scopeRef, windowFrom, windowTo } = incident;
  if (truncated)
    outputService.warn(t('incident.exportTruncated', { from: windowFrom, to: windowTo }));
  if (scopeKind === 'repo' && runsBy.length === 0) {
    outputService.warn(t('incident.runsNotRead', { id: scopeRef }));
  }
}

function printExport(result: ExportResult): void {
  outputService.success(
    t('incident.exported', {
      id: result.incident,
      dir: result.directory,
      rows: result.timelineRows,
    })
  );
  if (result.unreadable > 0)
    outputService.warn(t('forensics.unreadable', { count: result.unreadable }));
  const verification = result.verification;
  if (result.rawTooLarge) {
    outputService.info(t('incident.rawTooLarge'));
  } else if (verification === null) {
    outputService.info(t('incident.rawListed', { count: result.rawFiles }));
  } else if (verification.clean) {
    outputService.info(t('incident.rawVerified', { count: verification.files }));
  } else {
    for (const g of verification.gaps)
      outputService.warn(t('forensics.verifyGap', { ref: g.ref, reason: g.reason }));
    for (const e of verification.edits)
      outputService.warn(t('forensics.verifyEdit', { ref: e.ref, reason: e.reason }));
    outputService.warn(
      t('incident.rawNotVerified', {
        gaps: verification.gaps.length,
        edits: verification.edits.length,
      })
    );
  }
}

/** The repository GUID the account store keys evidence by, and the name its forks take. */
export async function configRepo(ref: string): Promise<DeclareRepo> {
  // Loaded here because only the declare path needs it. repo-ref-local, not repo-target: incident reaches no machine itself (its fork and level switch are child rdc processes), and repo-target imports the executor.
  const { resolveRepoRefLocal } = await import('../utils/repo-ref-local.js');
  const { configService } = await import('../services/config/config-resources.js');
  const { name, repoKey } = await resolveRepoRefLocal(ref);
  const repo = await configService.getRepository(repoKey);
  if (!repo?.repositoryGuid) {
    throw new CliExitError(ERROR_CODES.NOT_FOUND, t('forensics.noRepoGuid', { name }));
  }
  return { guid: repo.repositoryGuid, name };
}

const defaultDeclareDeps = (): DeclareDeps => ({
  client: new ForensicsClient(),
  repo: configRepo,
  steps: childMachineSteps,
  now: () => new Date(),
});

/**
 * `rdc incident declare <ref>`: the account record first, then the forensic fork and the switch
 * to Full capture, each step reported. A failed step exits 1 and names the `--resume` command.
 */
export async function runIncidentDeclare(
  ref: string,
  options: DeclareOptions,
  deps: DeclareDeps = defaultDeclareDeps()
): Promise<DeclareResult> {
  const result = await declareIncident(ref, options, deps);
  if (result.retry !== null) setExitCode(1);
  if (getOutputFormat() === 'json') {
    const view = await changedIncidentView(deps.client, result.incident, deps.now());
    outputService.print({ ...result, incident: view }, 'json');
  } else {
    printDeclare(result);
  }
  return result;
}

function printDeclare(result: DeclareResult): void {
  outputService.success(
    t('incident.declared', {
      id: result.incident.id,
      from: result.incident.windowFrom,
      to: result.incident.windowTo,
    })
  );
  for (const step of result.steps) {
    const values = { name: step.name, detail: step.detail ?? '' };
    if (step.outcome === 'ok') outputService.info(t('incident.stepOk', values));
    else if (step.outcome === 'skipped') outputService.info(t('incident.stepSkipped', values));
    else outputService.warn(t('incident.stepFailed', values).trimEnd());
  }
  if (result.retry !== null) outputService.warn(t('incident.retry', { command: result.retry }));
}

/** `rdc incident close <id>`: close the incident; its hold and lock rules end 30 days later. */
export async function runIncidentClose(
  id: string,
  deps: IncidentDeps = defaultDeps()
): Promise<void> {
  const incident = await deps.client.findIncident(id);
  const closed = await deps.client.closeIncident(incident.id);
  if (getOutputFormat() === 'json') {
    outputService.print(await changedIncidentView(deps.client, closed, deps.now()), 'json');
    return;
  }
  outputService.success(t('incident.closed', { id: closed.id, at: closed.releaseAt ?? '' }));
}

export function registerIncidentCommand(program: Command): void {
  const incident = program
    .command('incident')
    .summary(t('commands.incident.descriptionShort'))
    .description(t('commands.incident.description'));

  incident
    .command('status')
    .summary(t('commands.incident.status.descriptionShort'))
    .description(t('commands.incident.status.description'))
    .argument('[id]', t('commands.incident.idArgument'))
    .action(async (id: string | undefined) => {
      try {
        await runIncidentStatus(id);
      } catch (error) {
        handleError(error);
      }
    });

  incident
    .command('declare')
    .summary(t('commands.incident.declare.descriptionShort'))
    .description(t('commands.incident.declare.description'))
    .argument('<ref>', t('options.repoRef'))
    .option('--since <when>', t('commands.repo.rowsSinceOption'))
    .option('--until <when>', t('commands.repo.rowsUntilOption'))
    .option('--aware-at <when>', t('commands.incident.declare.awareAtOption'))
    .option('--resume <id>', t('commands.incident.declare.resumeOption'))
    .action(async (ref: string, options: DeclareOptions) => {
      try {
        await runIncidentDeclare(ref, options);
      } catch (error) {
        handleError(error);
      }
    });

  incident
    .command('close')
    .summary(t('commands.incident.close.descriptionShort'))
    .description(t('commands.incident.close.description'))
    .argument('<id>', t('commands.incident.idArgument'))
    .action(async (id: string) => {
      try {
        await runIncidentClose(id);
      } catch (error) {
        handleError(error);
      }
    });

  incident
    .command('export')
    .summary(t('commands.incident.export.descriptionShort'))
    .description(t('commands.incident.export.description'))
    .argument('<id>', t('commands.incident.idArgument'))
    .option('--out <dir>', t('commands.incident.export.outOption'))
    .option('--stage <stage>', t('commands.incident.export.stageOption'))
    .option('--format <format>', t('commands.incident.export.formatOption'))
    .option('--force', t('options.forceOutput'))
    .action(async (id: string, options: ExportOptions) => {
      try {
        await runIncidentExport(id, options);
      } catch (error) {
        handleError(error);
      }
    });
}
