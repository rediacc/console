/**
 * Shared repository function executor.
 * Validates repo, executes via localExecutorService, renders unified timeline.
 */
import { formatElapsed } from '@rediacc/shared/formatters/elapsed';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import {
  ensureRepositoryNetworkId,
  networkIdConflictMessage,
  parseNetworkIdConflict,
} from '../services/config/network-id-discovery.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import { type ExecuteResult, getExecutor } from '../services/executor/executor-factory.js';
import type { ExecuteOptions } from '../services/executor/types.js';
import { runCommandJob } from '../services/jobs/command-job.js';
import type { PlannedStep } from '../services/jobs/steps.js';
import { oldCopyRefusal } from '../services/repo/old-copy-refusal.js';
import { recordedDatastoreMount } from '../services/repo/repo-location.js';
import { stateMismatch } from './cli-exit-error.js';
import { renderLocalExecutionFailure } from './local-execution-failures.js';

export { recordedDatastoreMount };

/** Verbs of an EXISTING repo that must not re-allocate its network ID on a refusal. */
const NO_REALLOCATE_VERBS = new Set(['repository_up', 'repository_mount']);

export interface RepoFunctionMessages {
  starting: string;
  completed: string;
  failed: string;
}

/**
 * Ensure a repo's network ID against the placement it is RECORDED on (machine, named datastore,
 * cluster), so a record without an ID asks the right datastore before anything is allocated.
 */
export async function ensureRecordedNetworkId(
  repoKey: string,
  machine: string,
  kubeCluster?: string
): Promise<number> {
  const datastore = await recordedDatastoreMount(repoKey);
  return ensureRepositoryNetworkId(repoKey, {
    machine,
    ...(datastore !== undefined && { datastore }),
    ...(kubeCluster !== undefined && { kubeCluster }),
  });
}

/**
 * Execute a repository function on a remote machine.
 * Handles: validation, network ID, timeline rendering, error display.
 */
export async function executeRepoFunction(
  functionName: string,
  repoName: string,
  machineName: string,
  params: Record<string, unknown>,
  options: {
    debug?: boolean;
    skipRouterRestart?: boolean;
    kubeCluster?: string;
    /**
     * Capture the verb's stdout into `result.stdout` instead of letting the
     * step detector drop it. Needed by verbs whose OUTPUT IS THE ANSWER: the
     * default handler keeps step events and discards every other line, which
     * is right for `repo up`/`fork`/`push` and wrong for `backup verify`,
     * whose verdict vanished entirely (exit 0, empty stdout, in both text and
     * json modes) while renet was reporting {"status":"verified",...}.
     */
    captureOutput?: boolean;
    /**
     * The converted command's verb and its client-side steps (PLAN-detached-jobs
     * section 18). With a verb the call runs through `runCommandJob`: the steps
     * ride the job's ticket and run once the job is seen finished, here inside
     * the attach window or later in `rdc job wait` and the notice.
     */
    job?: { verb: string; steps: PlannedStep[] };
    /** A probe the command reads before going on: `--background` leaves it attached (ExecuteOptions.probe). */
    probe?: boolean;
    /**
     * A failure is an ANSWER the caller reads and refuses on in its own words, so it is not
     * rendered here: the rendering exits the process in agent mode, before the caller could
     * refuse or unwind what it registered (backup restore's stream probe, live 2026-11-05).
     */
    failureIsAnswer?: boolean;
    /** Called with a failure before it is rendered. It throws where it has a better sentence for it. */
    onFailure?: (result: ExecuteResult) => Promise<void>;
    /** Shows the events of the job in the place of the default. */
    onEvent?: ExecuteOptions['onEvent'];
  },
  messages: RepoFunctionMessages
): Promise<ExecuteResult> {
  // Validate repository exists in context
  const repo = await configService.getRepository(repoName);
  if (!repo) {
    throw new Error(`Repository "${repoName}" not found in context`);
  }
  if (!repo.credential) {
    outputService.warn(t('commands.repo.noCredential', { name: repoName }));
  }

  // Ensure network_id is assigned (auto-allocates for legacy repos without one)
  await ensureRepositoryNetworkId(repoName);

  outputService.info(messages.starting);

  const executeOptions = {
    functionName,
    machineName,
    kubeCluster: options.kubeCluster,
    // #74: declare the datastore the repo is RECORDED on. Undefined for a
    // {machine} placement, which correctly leaves the machine's own default in place.
    datastore: await recordedDatastoreMount(repoName),
    params: { repository: repoName, ...params },
    debug: options.debug,
    skipRouterRestart: options.skipRouterRestart,
    captureOutput: options.captureOutput,
    ...(options.onEvent ? { onEvent: options.onEvent } : {}),
    ...(options.probe ? { probe: true } : {}),
  };
  const result = options.job
    ? (await runCommandJob(options.job.verb, executeOptions, options.job.steps)).result
    : await getExecutor().execute(executeOptions);

  // The job outlived the attach window: the executor printed its ticket, and nothing has completed yet.
  if (result.state === 'running') {
    if (!result.success) setExitCode(result.exitCode);
    return result;
  }

  if (result.success) {
    renderSuccess(result, messages.completed);
  } else if (!options.failureIsAnswer) {
    await options.onFailure?.(result);
    await renderFailure(result, { functionName, repoName, machineName, failed: messages.failed });
  }

  return result;
}

/** Steps are rendered in real time by the onStdout step detector; only "Total: Xs" is left to show. */
function renderSuccess(result: ExecuteResult, completed: string): void {
  if (result.allSteps && result.allSteps.length > 0) {
    const totalMs = result.allSteps.reduce((sum, s) => sum + s.duration_ms, 0);
    outputService.info(`\nTotal: ${formatElapsed(totalMs)}`);
    outputService.setTimelineRendered();
  } else {
    outputService.success(completed);
  }
}

/**
 * A refusal for the old copy of an app throws the text with the names of this config. A network-ID
 * refusal on up/mount throws the text that names the holder and points to `rdc config reconcile`; every other failure gets the generic rendering.
 */
async function renderFailure(
  result: ExecuteResult,
  ctx: { functionName: string; repoName: string; machineName: string; failed: string }
): Promise<void> {
  const oldCopy = await oldCopyRefusal(result);
  if (oldCopy !== undefined) throw stateMismatch(oldCopy);
  const conflict = NO_REALLOCATE_VERBS.has(ctx.functionName)
    ? parseNetworkIdConflict(result)
    : undefined;
  if (conflict) {
    throw stateMismatch(networkIdConflictMessage(conflict, ctx.repoName, ctx.machineName));
  }
  renderLocalExecutionFailure(result, result.error ?? ctx.failed);
}
