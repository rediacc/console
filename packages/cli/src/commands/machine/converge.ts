/**
 * `rdc machine converge <name>`: restart every repo daemon still on an older
 * runtime layout onto the current one (agent/plans/PLAN-renet-runtime-converge.md, D5).
 *
 * The executor runs the same pass on its own after a renet upload; this verb is
 * the manual form: a dry run to see the plan, a resume after a failed pass, or
 * `--policy always` to also restart daemons started by an older renet binary.
 */

import { NETWORK_DEFAULTS } from '@rediacc/shared/config';
import { type Command, Option } from 'commander';
import { t } from '../../i18n/index.js';
import type { SFTPClient } from '../../remote/sftp/index.js';
import { outputService } from '../../services/core/output.js';
import { isMachineReadable } from '../../services/core/output-format.js';
import { reasonWithinLimits } from '../../services/core/outside-names.js';
import { setExitCode } from '../../services/core/request-context.js';
import { getExecutor } from '../../services/executor/executor-factory.js';
import { pendingExitCode, runCommandJob } from '../../services/jobs/command-job.js';
import { bindStepHandler, planStep } from '../../services/jobs/steps.js';
import {
  after,
  endingOfPass,
  endingUnknown,
  endWith,
  inOneText,
  type PassEnding,
} from '../../services/renet/converge-ending.js';
import { renetProvisioner } from '../../services/renet/renet-provisioner.js';
import {
  buildConvergeParams,
  CONVERGE_FUNCTION,
  type ConvergeOptions,
  type ConvergeReport,
  countConvergeResults,
  isRuntimeConvergeOptedOut,
  parseConvergeReport,
  RUNTIME_POLICIES,
  readRuntimeStatus,
  renderConvergeReport,
  routerRefreshAfterPass,
} from '../../services/renet/runtime-converge.js';
import type { OutputFormat } from '../../types/index.js';
import { getOutputFormat, handleError } from '../../utils/errors.js';
import { renderLocalExecutionFailure } from '../../utils/local-execution-failures.js';
import { assertMachineExists } from '../_validate.js';

interface ConvergeCommandOptions extends ConvergeOptions {
  json?: boolean;
  debug?: boolean;
}

function startingKey(dryRun: boolean | undefined): string {
  return dryRun ? 'commands.machine.converge.startingDryRun' : 'commands.machine.converge.starting';
}

/** The slice of a finished pass the settle reads: the job's exit and the report it printed. */
interface ConvergeOutcome {
  success: boolean;
  exitCode: number;
  stdout?: string;
}

/** Print the report, and end with the apps that are not back when the pass has failed. */
async function settleReport(
  machineName: string,
  report: ConvergeReport,
  { success, exitCode }: ConvergeOutcome,
  format: OutputFormat
): Promise<void> {
  const code = exitCode > 0 ? exitCode : 1;
  // A failed pass sets its code before the report prints, so the JSON envelope says success:false.
  if (!success) setExitCode(code);
  if (format === 'table') renderConvergeReport(report, machineName);
  const ending = success ? null : await endingOfPass(machineName, report);
  if (ending) endWith(ending, code, format);
  if (format !== 'table') outputService.print(report, format);
}

/** Print the report and settle the exit code; true when the pass succeeded. */
async function settleConvergeOutcome(
  machineName: string,
  result: ConvergeOutcome,
  format: OutputFormat
): Promise<boolean> {
  const report = parseConvergeReport(result.stdout);
  if (report) await settleReport(machineName, report, result, format);
  if (result.success) return true;
  // Without a report nothing explained the failure yet; with one, its lines named each failed repo.
  if (!report)
    renderLocalExecutionFailure(
      result,
      t('commands.machine.converge.failed', { machine: machineName })
    );
  return false;
}

/** The format a step prints in: `--json` rode the plan as a param, else the observer's own `-o`. */
function stepFormat(params: Record<string, unknown>): OutputFormat {
  return params.json === true ? 'json' : getOutputFormat();
}

bindStepHandler('settleConverge', async ({ machine, output, params }) => {
  const format = stepFormat(params);
  const passed = { success: true, exitCode: 0, stdout: output };
  const ok = await settleConvergeOutcome(machine, passed, format);
  if (ok && format === 'table') {
    outputService.success(t('commands.machine.converge.completed', { machine }));
  }
});

bindStepHandler('settleConvergeFailed', async ({ machine, output, exitCode, params }) => {
  await settleConvergeOutcome(
    machine,
    { success: false, exitCode: exitCode ?? 1, stdout: output },
    stepFormat(params)
  );
});

async function runConverge(machineName: string, options: ConvergeCommandOptions): Promise<void> {
  await assertMachineExists(machineName);
  const format: OutputFormat = options.json ? 'json' : getOutputFormat();
  if (format === 'table') {
    outputService.info(t(startingKey(options.dryRun), { machine: machineName }));
  }

  // One job; the report and the exit code are its steps, so a ticket handed back early settles nothing half-done.
  const json = options.json === true;
  const outcome = await runCommandJob(
    'machine converge',
    {
      functionName: CONVERGE_FUNCTION,
      machineName,
      params: buildConvergeParams(options),
      debug: options.debug,
      captureOutput: true,
    },
    [planStep('settleConverge', { json }), planStep('settleConvergeFailed', { json })]
  );
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
  } else if (
    !outcome.result.success &&
    outcome.result.error &&
    !parseConvergeReport(outcome.result.stdout)
  ) {
    // The failed step settles from the job's output and exit code alone; the executor's error text is the reason.
    outputService.error(outcome.result.error);
  }
}

export function registerConvergeCommand(machine: Command): void {
  machine
    .command('converge')
    .argument('<name>', t('options.name'))
    .summary(t('commands.machine.converge.descriptionShort'))
    .description(t('commands.machine.converge.description'))
    .option('--dry-run', t('commands.machine.converge.dryRunOption'))
    .option('--json', t('commands.machine.converge.jsonOption'))
    .option('--include-unknown', t('commands.machine.converge.includeUnknownOption'))
    .addOption(
      new Option('--policy <policy>', t('commands.machine.converge.policyOption'))
        .choices([...RUNTIME_POLICIES])
        .default('epoch')
    )
    .option('--continue-on-error', t('commands.machine.converge.continueOnErrorOption'))
    .option('--debug', t('options.debug'))
    .action(async (name: string, options: ConvergeCommandOptions) => {
      try {
        await runConverge(name, options);
      } catch (error) {
        handleError(error);
      }
    });
}

/**
 * The converge pass of `machine setup` (D5): after setup, a stale repo daemon
 * is moved onto the current layout, then the router refresh the renet upload
 * owed runs. Unlike the executor's pass this one does not wait for an upload in
 * this run: setup is the explicit place to repair a machine an earlier upload
 * left stale. The answer is how the pass ended when an app that ran before does
 * not run now, or when nobody can say so; setup itself already succeeded, and
 * the caller says both ({@link endSetup}).
 */
export async function convergeAfterSetup(
  machineName: string,
  session: {
    sftp: Pick<SFTPClient, 'exec'>;
    remoteRenetPath: string;
    datastore?: string;
    routerRefreshDue: boolean;
    /** Its host and port. */
    host: string;
  },
  options: { converge?: boolean; debug?: boolean }
): Promise<PassEnding | null> {
  let report: ConvergeReport | null = null;
  let ending: PassEnding | null = null;
  if (options.converge !== false && !isRuntimeConvergeOptedOut()) {
    ({ report, ending } = await runSetupPass(machineName, session, options.debug));
  }
  // A pass that moved a repo already refreshed the router (the executor does it after converge).
  const executorRefreshed = report !== null && countConvergeResults(report).converged > 0;
  const refresh = routerRefreshAfterPass({ due: session.routerRefreshDue, summary: null });
  if (refresh && !executorRefreshed) {
    // The job of the setup can have restarted it already, in this process or in another.
    const { sftp, remoteRenetPath, host } = session;
    const named = { name: machineName, host };
    if (await renetProvisioner.refreshRouter(sftp, remoteRenetPath, named, true)) {
      outputService.info(t('commands.machine.converge.routerRefreshed', { machine: machineName }));
    }
  }
  return ending;
}

/**
 * End `machine setup` with an app that is not back: the machine is set up, and the exit code is 1. A later command that only
 * found the step on its ticket says it as a warning and keeps its own exit code.
 */
export function endSetup(machine: string, ending: PassEnding, own: boolean): void {
  const whole = after(t('commands.machine.setup.isSetUp', { machine }), ending);
  if (!own) {
    outputService.warn(inOneText(whole));
    return;
  }
  endWith(whole);
  if (isMachineReadable()) outputService.print({ machine, setUp: true }, getOutputFormat());
}

/** The count of repos still on an older runtime layout, or null (after a warning) when the status cannot be read. */
async function readStaleCount(
  machineName: string,
  session: { sftp: Pick<SFTPClient, 'exec'>; remoteRenetPath: string; datastore?: string }
): Promise<number | null> {
  try {
    const status = await readRuntimeStatus(
      session.sftp,
      session.remoteRenetPath,
      session.datastore ?? NETWORK_DEFAULTS.DATASTORE_PATH,
      undefined,
      machineName
    );
    return status.stale;
  } catch (error) {
    outputService.warn(
      t('commands.machine.converge.statusUnreadable', {
        machine: machineName,
        error: reasonWithinLimits(error instanceof Error ? error.message : String(error)),
      })
    );
    return null;
  }
}

async function runSetupPass(
  machineName: string,
  session: { sftp: Pick<SFTPClient, 'exec'>; remoteRenetPath: string; datastore?: string },
  debug: boolean | undefined
): Promise<{ report: ConvergeReport | null; ending: PassEnding | null }> {
  const stale = await readStaleCount(machineName, session);
  if (stale === null || stale === 0) return { report: null, ending: null };

  outputService.info(t('commands.machine.converge.setupStarting', { machine: machineName, stale }));
  let result: Awaited<ReturnType<ReturnType<typeof getExecutor>['execute']>>;
  try {
    result = await getExecutor().execute({
      functionName: CONVERGE_FUNCTION,
      machineName,
      params: {},
      debug,
      captureOutput: true,
      quietSpinners: true,
    });
  } catch (error) {
    // Setup already succeeded, and the router refresh still comes.
    const reason = error instanceof Error ? error.message : String(error);
    return { report: null, ending: endingUnknown(machineName, reason) };
  }
  const report = parseConvergeReport(result.stdout);
  if (!report) return { report, ending: endingUnknown(machineName, result.error) };
  renderConvergeReport(report, machineName);
  return { report, ending: await endingOfPass(machineName, report) };
}
