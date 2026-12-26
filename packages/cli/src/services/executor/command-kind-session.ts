/**
 * The session of a command-kind job (`ExecuteOptions.commandKind`, PLAN-detached-jobs section 14): the renet binary is
 * brought to the machine, then one `job start --command` runs. A command kind carries no vault, so none of the
 * function-session work applies: no machine-setup verify (`setup` runs on a machine that has none yet), no license
 * pre-flight, no runtime converge pass.
 */

import type { SFTPClient } from '../../remote/sftp/index.js';
import { RENET_UNCHANGED_DETAIL } from '../../utils/timeline.js';
import { acquireRemoteRenet, type RenetAccess } from '../renet/renet-execution.js';
import { runJobExecution } from './detached-execution.js';
import type { ExecuteOptions, ExecuteResult } from './types.js';

const UNKNOWN_KIND_ACCESS: RenetAccess = 'read-only';

/**
 * Which renet each kind needs. The kinds that change the machine provision the binary (a stale one would refuse the
 * allow-list entry), and `backup-cancel` stops units on the machine; the reads run whatever renet is there.
 */
const COMMAND_KIND_ACCESS: Readonly<Record<string, RenetAccess>> = {
  setup: 'provision',
  'backup-unit': 'provision',
  'daemons-restart': 'provision',
  'list-all': 'read-only',
  'backup-cancel': 'provision',
  'backup-status': 'read-only',
  'backup-journal': 'read-only',
  'backup-schedule': 'provision',
  'license-status': 'read-only',
  'license-scan': 'read-only',
  'license-write': 'provision',
  'infra-push': 'provision',
};

/** The access of a kind; an unknown kind reads, and renet refuses it against its own allow-list. */
export function commandKindAccess(name: string): RenetAccess {
  return COMMAND_KIND_ACCESS[name] ?? UNKNOWN_KIND_ACCESS;
}

type Machine = Parameters<typeof acquireRemoteRenet>[2];

/** One executor-side step of a call, as `ExecuteResult.cliSteps` keeps it. */
type CliStep = NonNullable<ExecuteResult['cliSteps']>[number];

/** The name of the machine leg of a call whose renet run streamed no step of its own. */
export const RENET_RUN_STEP = 'renet_run';

/**
 * Add the machine leg of a finished call, `renet_run` from `startMs` to now, when renet streamed no
 * step of its own: a `list-all` or `repository_health` run reports none, so its whole machine time
 * was missing from the run's timing (worklist 3b7bc3fd: 24 of 36 seconds of a `machine health`
 * run had no leg). A call handed back as a running job has no end yet and adds nothing.
 */
export function pushRenetRunStep(
  cliSteps: CliStep[],
  result: ExecuteResult,
  startMs: number
): void {
  if (result.state === 'running' || (result.steps?.length ?? 0) > 0) return;
  cliSteps.push({ name: RENET_RUN_STEP, duration_ms: Date.now() - startMs, startedAtMs: startMs });
}

export async function runCommandKindSession(
  sftp: SFTPClient,
  config: { renetPath: string },
  machine: Machine,
  sshPrivateKey: string,
  options: ExecuteOptions,
  timing: { startTime: number; cliSteps: CliStep[] }
): Promise<ExecuteResult> {
  const { startTime, cliSteps } = timing;
  const kind = options.commandKind?.name ?? options.functionName;
  const provisionStart = Date.now();
  const { remotePath, uploaded } = await acquireRemoteRenet(
    commandKindAccess(kind),
    config,
    machine,
    sshPrivateKey,
    {
      debug: options.debug,
      skipRouterRestart: options.skipRouterRestart,
      machineName: options.machineName,
    },
    sftp
  );
  // The version check and any upload are the kind's provisioning leg, as for a function session.
  cliSteps.push({
    name: 'renet_provision',
    duration_ms: Date.now() - provisionStart,
    startedAtMs: provisionStart,
    ...(!uploaded && { detail: RENET_UNCHANGED_DETAIL }),
  });
  // No vault: the kind's argv comes from `--args`. A payload kind sends its blob where a vault goes, and renet reads nothing else from stdin but the secret prefix.
  const runStart = Date.now();
  const result = await runJobExecution(
    remotePath,
    options.commandKind?.payload ?? '',
    options,
    machine,
    sshPrivateKey
  );
  pushRenetRunStep(cliSteps, result, runStart);
  // The config, connect, provisioning and machine legs ride the result, as a function session's do.
  return {
    ...result,
    durationMs: Date.now() - startTime,
    cliSteps: [...cliSteps],
    allSteps: [...cliSteps, ...(result.steps ?? [])],
  };
}
