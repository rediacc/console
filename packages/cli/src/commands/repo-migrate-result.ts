import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { bindStepHandler } from '../services/jobs/steps.js';
import { telemetryService } from '../services/telemetry/telemetry.js';
import { formatBytes } from '../utils/format.js';
import { formatStepDuration } from '../utils/timeline.js';

/** One transfer of the migrate as renet recorded it in the job's `migrate_result` line. */
interface MigratePhaseResult {
  name: string;
  transferredBytes: number;
  transferMs: number;
}

export interface MigrateJobResult {
  phases: MigratePhaseResult[];
  /** Undefined when renet's value is missing or invalid; the Downtime line is then omitted, the phase lines still print. */
  downtimeMs?: number;
}

const MIGRATE_PHASE_NAMES = new Set(['bulk', 'cutover']);

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** A phase entry with a known name and finite numbers. Bytes of -1 (renet could not measure) stay; other negatives do not. */
function validPhase(raw: unknown): MigratePhaseResult | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { name, transferredBytes, transferMs } = raw as Record<string, unknown>;
  if (typeof name !== 'string' || !MIGRATE_PHASE_NAMES.has(name)) return undefined;
  if (!isFiniteNumber(transferredBytes) || !isFiniteNumber(transferMs)) return undefined;
  if (transferredBytes < -1 || transferMs < 0) return undefined;
  return { name, transferredBytes, transferMs };
}

function parseResultLine(rawLine: string): MigrateJobResult | undefined {
  const start = rawLine.indexOf('{');
  if (start < 0) return undefined;
  try {
    const parsed = JSON.parse(rawLine.slice(start)) as {
      migrate_result?: { phases?: unknown; downtimeMs?: unknown };
    };
    const result = parsed.migrate_result;
    if (!result || !Array.isArray(result.phases)) return undefined;
    const downtimeMs =
      isFiniteNumber(result.downtimeMs) && result.downtimeMs >= 0 ? result.downtimeMs : undefined;
    const phases = result.phases.map(validPhase).filter((p) => p !== undefined);
    return { phases, downtimeMs };
  } catch {
    // Not the result line (log text, a partial line).
    return undefined;
  }
}

/** The `migrate_result` line renet's `repository migrate` prints last: per-phase bytes and time, and the downtime window. Invalid phase entries are dropped. */
export function extractMigrateResult(output: string | undefined): MigrateJobResult | undefined {
  if (!output) return undefined;
  for (const rawLine of output.split('\n')) {
    const result = parseResultLine(rawLine);
    if (result) return result;
  }
  return undefined;
}

/** Renet reports -1 when the push could not tell; 0 is a genuine measurement (a cutover with nothing left to send). */
function phaseStatsLine(key: string, phase: MigratePhaseResult | undefined): string | undefined {
  if (!phase || phase.transferredBytes < 0) return undefined;
  return `  ${t(key, {
    transferred: formatBytes(phase.transferredBytes),
    duration: formatStepDuration(phase.transferMs),
  })}`;
}

/**
 * Print what the migrate job measured: the hot transfer, the cutover transfer and the downtime window, as a summary
 * of finished work. renet prints the result after the cutover marker, so it cannot run earlier than the job's success
 * step. It runs there so the same lines appear when the migrate finished in the foreground and when
 * `rdc job wait <id>` reads the result later. An observer that has no output prints nothing. A rendering failure
 * never aborts the migrate: the report is informational, and the step after it starts the app at its new home.
 */
export function renderMigrateResult(output: string | undefined): void {
  try {
    const result = extractMigrateResult(output);
    if (!result) return;
    const lines = [
      phaseStatsLine(
        'commands.repo.migrate.phase1Stats',
        result.phases.find((p) => p.name === 'bulk')
      ),
      phaseStatsLine(
        'commands.repo.migrate.phase2Stats',
        result.phases.find((p) => p.name === 'cutover')
      ),
      // Without a last copy nothing was stopped: this was the first copy of one of several, and its time is 0.
      result.downtimeMs === undefined ||
      (result.downtimeMs === 0 && !result.phases.some((p) => p.name === 'cutover'))
        ? undefined
        : `  ${t('commands.repo.migrate.downtime', { duration: formatStepDuration(result.downtimeMs) })}`,
    ];
    for (const line of lines) if (line !== undefined) outputService.info(line);
  } catch (err) {
    // Omit the lines; the migrate continues. The failure is still recorded, so a broken output sink is not silent.
    telemetryService.trackError(err, {
      operation: 'repo.migrate.report_result',
    });
  }
}

bindStepHandler('reportMigrateResult', ({ output }) => {
  renderMigrateResult(output);
  return Promise.resolve();
});
