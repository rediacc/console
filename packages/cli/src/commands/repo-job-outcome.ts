import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { isMachineReadable } from '../services/core/output-format.js';
import { setExitCode } from '../services/core/request-context.js';
import { type CommandJobOutcome, pendingExitCode } from '../services/jobs/command-job.js';
import { outstandingSteps } from '../services/jobs/run-job.js';
import { getOutputFormat } from '../utils/errors.js';
import { renderLocalExecutionFailure } from '../utils/local-execution-failures.js';

/**
 * Settle the outcome of a converted repo verb's one job. A pending outcome (`--background`, the proxy window, a lost
 * tail) owes its steps to the ticket and only sets the exit code the executor reported. A failed job renders its
 * failure. A finished one has already run its steps inside the attach window, so a step that did not finish is named
 * and fails the command. Returns true only when the job finished successfully with every step, so a caller that
 * prints success on the return value never does while a step is owed.
 */
export function settleRepoJob(
  verb: string,
  outcome: CommandJobOutcome,
  failedMessage: string
): boolean {
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
    return false;
  }
  if (!outcome.result.success) {
    renderLocalExecutionFailure(outcome.result, failedMessage);
    return false;
  }
  const unfinished = outstandingSteps(outcome.steps);
  if (unfinished.length > 0) {
    outputService.warn(t('commands.job.stepsUnfinished', { verb, steps: unfinished.join(', ') }));
    setExitCode(1);
    return false;
  }
  return true;
}

/**
 * What a finished repo verb did, as data on stdout under a machine-readable `-o`, in the shape `repo create` answers
 * with (`printCreateResult`) plus the action. A terminal keeps the human timeline. Never called for a failure, which
 * prints its own error envelope, or for a job handed back as a ticket, which has done nothing yet.
 */
export function printRepoResult(result: {
  repository: string;
  repositoryGuid: string | undefined;
  machine: string;
  action: 'up' | 'mount' | 'down' | 'unmount' | 'delete';
  /** The fields of renet's own answer, under its names. */
  answer?: object;
}): void {
  const format = getOutputFormat();
  if (!isMachineReadable(format)) return;
  const { answer, ...known } = result;
  outputService.print({ ...answer, ...known }, format);
}
