/**
 * The timeline rendering of `rdc repo fork`: the streamed renet-event handler and the final
 * timeline, timing summary and total. The fork orchestration lives in repo-fork.ts.
 */

import { formatElapsed } from '@rediacc/shared/formatters/elapsed';
import { t } from '../i18n/index.js';
import { plainEvent, programLines } from '../services/core/foreign-text.js';
import { outputService } from '../services/core/output.js';
import { isMachineReadable } from '../services/core/output-format.js';
import { writeProgress } from '../services/core/progress-output.js';
import { writeStderr } from '../services/core/request-context.js';
import { type ExecuteResult, type RenetEvent } from '../services/executor/executor-factory.js';
import { localExecutorService } from '../services/executor/local-executor.js';
import type { StepRunReport } from '../services/jobs/run-job.js';
import { CLAIM_TIMING } from '../services/jobs/step-timing.js';
import { debugEnabled } from '../utils/debug.js';
import { getOutputFormat } from '../utils/errors.js';
import {
  buildTimingSummary,
  getActiveLabel,
  getDoneLine,
  recordTimelineStep,
  type TimelineStep,
} from '../utils/timeline.js';
import type { ForkActionOptions, ForkPlan } from './repo-fork.js';

/** Print one completed-step line in the streamed timeline format. */
function printStepLine(step: TimelineStep): void {
  writeProgress(`✔ ${getDoneLine(step.name, step.detail)} (${formatElapsed(step.duration_ms)})\n`);
}

/** Print "Total: <wall>" once at the true end and mark the timeline rendered. */
function renderTimelineTotal(wallMs: number): void {
  writeProgress(`\nTotal: ${formatElapsed(wallMs)}\n`);
  outputService.setTimelineRendered();
}

/** Handle a log event: only show errors/warnings. */
function handleLogEvent(event: RenetEvent): void {
  if (event.level === 'error' || event.level === 'fatal' || event.level === 'warning') {
    writeStderr(`  ${event.msg ?? ''}\n`);
  }
}

/** Handle a step_done event: render and record the step. */
function handleStepDoneEvent(
  event: RenetEvent,
  allSteps: TimelineStep[],
  startedAtMs?: number
): void {
  if (!event.name || event.duration_ms === undefined) return;
  writeProgress(
    `\r✔ ${getDoneLine(event.name, event.detail)} (${formatElapsed(event.duration_ms)})\n`
  );
  allSteps.push({
    name: event.name,
    duration_ms: event.duration_ms,
    detail: event.detail,
    ...(startedAtMs === undefined ? {} : { startedAtMs }),
  });
}

/** Create an event handler for streaming renet events during fork/up legs. A fork that is held is noted on the plan. */
export function createForkEventHandler(
  allSteps: TimelineStep[],
  plan?: Pick<ForkPlan, 'routeHeld'>
): (event: RenetEvent) => void {
  // step_start arrival times anchor the end-of-run waterfall chart.
  const stepStarts = new Map<string, number>();
  return (said: RenetEvent) => {
    const event = plainEvent(said);
    switch (event.type) {
      case 'log':
        handleLogEvent(event);
        break;
      case 'step_start':
        if (event.name) stepStarts.set(event.name, Date.now());
        writeProgress(`⠋ ${getActiveLabel(event.name ?? '')}...`);
        break;
      case 'step_done': {
        const startedAtMs = event.name ? stepStarts.get(event.name) : undefined;
        if (event.name) stepStarts.delete(event.name);
        handleStepDoneEvent(event, allSteps, startedAtMs);
        break;
      }
      case 'run_data':
        if (plan && event.key === 'routeHeld' && event.value === true) plan.routeHeld = true;
        break;
      case 'output':
        if (
          event.msg &&
          (event.msg.includes('✔') || event.msg.includes('✗') || event.msg.includes('Error'))
        ) {
          writeProgress(`  ${programLines(event.msg)}`);
        }
        break;
    }
  };
}

/**
 * Render the end-of-run timing charts (bars + waterfall + attribution).
 * TTY-gated; REDIACC_DEBUG=timing (or 1/*) forces rendering for piped output.
 */
function printTimingSummary(plan: ForkPlan, steps: TimelineStep[], wallMs: number): void {
  if (!process.stdout.isTTY && !debugEnabled('timing')) return;
  const summary = buildTimingSummary(steps, wallMs, {
    epochMs: plan.startedAt,
    suggestDetach: Boolean(plan.options.up && !plan.options.detach),
  });
  if (summary) writeProgress(`\n${summary}\n`);
}

/**
 * Render the final timeline: CLI steps from each execute leg (recorded but
 * not streamed under quietSpinners), then orchestrated phases, then a single
 * wall-clock Total. Streamed renet steps were already printed live.
 */
export function finishTimeline(
  plan: ForkPlan,
  orchestrated: TimelineStep[],
  renetSteps: TimelineStep[],
  results: (ExecuteResult | undefined)[]
): void {
  const cliSteps = results.flatMap((r) => r?.cliSteps ?? []);
  for (const step of cliSteps) {
    printStepLine(step);
  }
  for (const step of orchestrated) {
    printStepLine(step);
  }
  if (cliSteps.length + orchestrated.length + renetSteps.length > 0) {
    const wallMs = Date.now() - plan.startedAt;
    renderTimelineTotal(wallMs);
    if (plan.options.detach && plan.options.up) {
      outputService.info(t('commands.repo.fork.detachedHint', { machine: plan.options.machine }));
    }
    printTimingSummary(plan, [...cliSteps, ...orchestrated, ...renetSteps], wallMs);
  } else {
    outputService.success(
      t('commands.repo.fork.completed', {
        repository: plan.forkKey,
        machine: plan.options.machine,
      })
    );
  }
}

/**
 * The fork's own result as data, printed on stdout under a machine-readable `-o` (json, yaml, csv): the
 * new repository's name, GUID and machine and the parent it was forked from. The executor runs every
 * command with `--output json`, so this document is what a served fork answers with, and what an AI chat
 * reads back as the tool call's output. A terminal keeps the human timeline and prints no table.
 */
export function printForkResult(plan: ForkPlan): void {
  // The fact alone: an AI reads the line too, and a command that opens the fork would read like an order.
  if (plan.routeHeld) {
    outputService.warn(t('commands.repo.fork.routeHeld', { repository: plan.forkKey }));
  }
  const format = getOutputFormat();
  if (!isMachineReadable(format)) return;
  outputService.print(
    {
      repository: plan.forkKey,
      repositoryGuid: plan.repositoryGuid,
      machine: plan.options.machine,
      parent: plan.parent,
      ...(plan.routeHeld && { routeHeld: true }),
    },
    format
  );
}

/** The timeline name of a ticket step: the existing phase name where one exists, else the step's own. */
const TICKET_STEP_TIMELINE: Readonly<Record<string, string>> = {
  [CLAIM_TIMING]: 'step_claim',
  identityRefresh: 'identity_refresh',
  reconcileBackupSchedules: 'backup_schedule',
  postRepoUpTasks: 'post_up',
  forkUp: 'fork_up',
};

/** Append the job's ticket-step timings (claims and each step that ran here) to the timeline. */
export function recordTicketStepTimings(steps: TimelineStep[], report: StepRunReport): void {
  for (const timing of report.timings ?? []) {
    steps.push({
      name: TICKET_STEP_TIMELINE[timing.name] ?? timing.name,
      duration_ms: timing.duration_ms,
      startedAtMs: timing.startedAtMs,
    });
  }
}

/**
 * Fire the deferred license-identity refresh. Runs concurrent with the up
 * portion (legacy leg) or the post-up tasks (compound leg). Warn-only: a
 * failed refresh never fails the fork.
 */
export function startIdentityRefresh(
  steps: TimelineStep[],
  options: ForkActionOptions,
  forkParams: Record<string, unknown>
): Promise<void> {
  return recordTimelineStep(
    steps,
    'identity_refresh',
    () => localExecutorService.refreshIdentityFor('repository_fork', options.machine, forkParams),
    { parallel: true }
  ).catch((error: unknown) => {
    outputService.warn(
      `License identity refresh failed (non-fatal): ${error instanceof Error ? error.message : String(error)}`
    );
  });
}
