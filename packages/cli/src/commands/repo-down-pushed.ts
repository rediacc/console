/**
 * `repo down <name>@<machine>` of a copy that `repo push` left there, so that it can be deleted. The repository itself runs on where
 * the config has it. No other command starts, opens or changes such a copy.
 */

import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import type { ExecuteResult } from '../services/executor/types.js';
import { runCommandJob } from '../services/jobs/command-job.js';
import { deleteCommand, downCommand, exactRef } from '../services/repo/exact-ref.js';
import { configMachines } from '../services/repo/kept-disks.js';
import { findCopyRow, findPushedCopy, type PushedCopy } from '../services/repo/pushed-copy.js';
import { andForPerson } from '../utils/ai-asking.js';
import { stateMismatch } from '../utils/cli-exit-error.js';
import { getOutputFormat } from '../utils/errors.js';
import { renderLocalExecutionFailure } from '../utils/local-execution-failures.js';
import { personOnly } from '../utils/person-only.js';
import { assertHomeElsewhere, isForPersonAlone, refuseService } from './pushed-copy-rules.js';
import { readAutostart } from './repo-down-said.js';
import { printRepoResult } from './repo-job-outcome.js';

interface PushedDownOptions {
  unmount?: boolean;
  debug?: boolean;
  skipRouterRestart?: boolean;
  dryRun?: boolean;
}

interface Settle {
  repository: string;
  home: string;
  machine: string;
  /** The delete of the copy. */
  command: string;
}

const withNext = (
  key: 'machineGone' | 'notThere' | 'closed' | 'startsAgain',
  { command, ...about }: Settle
): string =>
  andForPerson(
    t(`commands.repo.down.pushed.${key}`, about),
    t(`commands.repo.down.pushed.${key}Next`, { ...about, command })
  );

/** Who may, known without a machine. `command` is for a terminal. */
async function assertMayStop(copy: PushedCopy, command: string): Promise<void> {
  const { key: repository, machine } = copy;
  refuseService(copy, command);
  if (await isForPersonAlone(copy)) {
    throw personOnly(t('commands.repo.down.pushed.personOnly', { repository, machine }), {
      details: ['AGENT_BLOCKED'],
    });
  }
}

/** Stop the pushed copy that `ref` means. False when it means none. */
export async function stoppedAsPushed(ref: string, options: PushedDownOptions): Promise<boolean> {
  const copy = await findPushedCopy(ref);
  if (copy === undefined) return false;
  const { key: repository, record, home, machine } = copy;
  const about = { repository, home, machine };
  const exact = await exactRef(repository);
  await assertMayStop(copy, downCommand(exact, machine, options.unmount ? '--unmount' : ''));
  const settle = { ...about, command: deleteCommand(exact, machine) };
  if (!(await configMachines()).includes(machine)) {
    throw stateMismatch(withNext('machineGone', settle));
  }
  await assertHomeElsewhere(copy);
  const found = await findCopyRow(copy, options.debug);
  if (found === undefined) throw stateMismatch(withNext('notThere', settle));
  if (options.dryRun) {
    const facts = { dryRun: true, repository, machine, guid: record.repositoryGuid };
    const params = options.unmount ? { unmount: true } : {};
    outputService.print({ ...facts, home, pushedCopy: true, params }, getOutputFormat());
    return true;
  }
  outputService.info(t('commands.repo.down.pushed.starting', about));
  const result = await stop(copy, found, options);
  if (result.success && result.state !== 'running') sayStopped(copy, result, options, settle);
  else sayNotStopped(result);
  return true;
}

/** A job that goes on without this command has printed its ticket already. */
function sayNotStopped(result: ExecuteResult): void {
  if (result.state !== 'running') {
    renderLocalExecutionFailure(result, t('commands.repo.down.failed'));
  } else if (!result.success) {
    setExitCode(result.exitCode);
  }
}

async function stop(
  { record, machine }: PushedCopy,
  { row, datastore }: { row: Record<string, unknown>; datastore?: string },
  { unmount, debug, skipRouterRestart }: PushedDownOptions
): Promise<ExecuteResult> {
  // The network of the copy as its machine says it: the one in the config can be that of another repository there.
  const own = typeof row.network_id === 'number' ? row.network_id : 0;
  const call = {
    functionName: 'repository_down',
    machineName: machine,
    ...(datastore !== undefined && { datastore }),
    params: { repository: record.repositoryGuid, network_id: own, ...(unmount && { unmount }) },
    debug,
    skipRouterRestart,
  };
  return (await runCommandJob('repo down', call, [])).result;
}

function sayStopped(
  { key: repository, record, machine }: PushedCopy,
  { stdout }: ExecuteResult,
  { unmount }: PushedDownOptions,
  settle: Settle
): void {
  const autostart = readAutostart(stdout);
  const about = { repository, machine };
  outputService.success(
    unmount ? withNext('closed', settle) : t('commands.repo.down.pushed.stopped', about)
  );
  if (autostart === true) {
    outputService.warn(withNext('startsAgain', settle));
  }
  printRepoResult({
    repository,
    repositoryGuid: record.repositoryGuid,
    machine,
    action: unmount ? 'unmount' : 'down',
    ...(autostart !== undefined && { answer: { autostart } }),
  });
}
