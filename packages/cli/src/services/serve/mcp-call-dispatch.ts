/**
 * The dispatch of one hosted MCP call, with its audit and its answer window (agent/plans/PLAN-rmcp-agent-grants.md Design 4).
 *
 * A mutating command is audited as `started` first and is refused (AUDIT_UNAVAILABLE) when that record cannot be delivered,
 * as `/v1/command` does: a change the executor cannot record is not made. The command then runs against the grant session's
 * config, counted as one running dispatch until it settles, and its outcome is audited whenever it ends, also after the call
 * has answered a job handle. The call waits at most `windowMs`: a run that has started a job by then is {@link HandedBack}, one
 * that has not is {@link WindowPassed}, and either way the dispatch keeps running.
 *
 * Every dispatch is a row of the account's run index under its request id, as a `/v1/command` run is (server.ts): the AI
 * chat's "Used in this session" panel, a reopened reply's output and the context note's trace all read that row by the id
 * `toolRequestId` gives (bench verification 2026-11-30: chat runs had no row, so none of the three found one). A run handed
 * back as a detached job is followed by this process through `followJob` until the job ends, as server.ts follows a
 * `/v1/command` run, so its row ends `succeeded` or `failed` instead of lapsing to `lost`.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { AiToolRun, requestOf } from '../ai/tools.js';
import type { ForensicsTicket } from '../forensics/client.js';
import type { AgentGrantHandle } from './agent-grant-session.js';
import { AuditUnavailableError } from './audit.js';
import type { BusyCounter } from './busy.js';
import { callerOf, type DispatchOutcome, dispatchCommand } from './command-dispatch.js';
import type { ExecutorAuditEvent, ServeDeps } from './deps.js';
import { IntentSaveError } from './intent-flush.js';
import { isLimited, targetFrom } from './mcp-call-scope.js';
import { isReadOnlyCommand } from './policy.js';
import { type KeySource, resultKeyReader, tailKeyReader } from './request-keys.js';
import { openingSteps, type RequestTiming } from './request-timing.js';
import { telemetryOrgOf } from './route-span.js';
import { type JobFollow, settledRunState, streamOf } from './run-index.js';
import { sliceRecorderOf } from './sliced-config.js';
import { startIdOf } from './started-jobs.js';

/** A run that started a job and passed the answer window: the job keeps running, the call answers its handle. */
export class HandedBack extends Error {
  constructor(
    readonly jobId: string,
    readonly machine: string | undefined,
    /** Ends with the dispatch, which goes on after the answer. */
    readonly settled?: Promise<unknown>
  ) {
    super('handed back');
  }
}

/** A run that passed the answer window before it started a job. */
export class WindowPassed extends Error {
  constructor(
    /** Ends with the dispatch, which goes on after the answer. */
    readonly settled?: Promise<unknown>
  ) {
    super('the window passed');
  }
}

export interface DispatchCall {
  deps: ServeDeps;
  busy: BusyCounter;
  handle: AgentGrantHandle;
  requestId: string;
  /** How long the call waits for the dispatch, in milliseconds. */
  windowMs: number;
  /** Follow each job to its end, also past `windowMs`: the call answers then, and the dispatch goes on here. */
  attachWhole?: boolean;
  /** Told of every machine job the dispatch starts, also after the call answered (an AI chat cancels them on abort). */
  onJobStarted?: (jobId: string, machine: string | undefined) => void;
  /** The request's single-use forensics read ticket, handed to the dispatch (PLAN-forensics-investigation D8). */
  forensicsTicket?: ForensicsTicket;
  /** The console config session of a chat on the caller's own config. */
  configSessionId?: string;
  /** Where the run's tail scope key comes from: the turn request's sealed keys (request-keys.ts). */
  keySource?: KeySource;
  /**
   * Hands the run's pending config change to the client and waits until it is saved
   * (intent-flush.ts): before each machine call, and once more when the dispatch ends. Absent, a
   * run that changes the config fails at its first machine call (nobody can save the change).
   */
  flushIntents?: () => Promise<void>;
  /**
   * One read of the job a handed-back run started (request-config.ts `followHandedBackJob`, injected through the route helpers),
   * so this process ends the detached row `succeeded`/`failed` once the job does; absent, the row waits for a client poll
   * and lapses to `lost`.
   */
  followJob?: (jobId: string, machine: string | undefined) => Promise<JobFollow>;
  /**
   * The timing of the request this call rides (an AI chat turn's): the run's steps are measured
   * from the account server's receipt of the turn, and the run opens with the turn's legs and the
   * turn's wait before this call (`ai_turn`).
   */
  timing?: RequestTiming;
}

/**
 * The run index row of one dispatch, or undefined when the executor keeps no index. The tail is sealed under the tail
 * scope key the turn request carried (its conversation's); a grant-bound call (an agent grant names no console
 * session) records its row with no tail.
 */
function beginRun(
  call: DispatchCall,
  pathKey: string,
  target: { machine: string | undefined; repo: string | undefined }
) {
  const { deps, handle, requestId, keySource, followJob, timing } = call;
  const { principal } = handle;
  const ownSession = handle.grantId === '';
  return deps.runIndex?.begin({
    principal,
    runId: requestId,
    pathKey,
    ...(followJob ? { followJob } : {}),
    ...(timing ? { originMs: timing.originMs } : {}),
    ...present('machine', target.machine),
    ...present('repo', target.repo),
    ...(ownSession && keySource
      ? {
          tailKey: tailKeyReader(keySource, requestId),
          resultKey: resultKeyReader(keySource, requestId),
        }
      : {}),
  });
}

/**
 * The flush of a run that has no client to save its change (an AI task, which streams to nobody): a
 * run on a slice that changed the config fails, naming why, instead of acting on a change nobody
 * saves. A run on no slice, or one that changed nothing, passes.
 */
function refuseUnsavedChange(config: RdcConfig): () => Promise<void> {
  return () => {
    if (!sliceRecorderOf(config)?.intents()) return Promise.resolve();
    return Promise.reject(
      new IntentSaveError(
        'This run changes the config, and nothing here can save the change: run the command from the console or a chat.'
      )
    );
  };
}

/** `{[key]: value}` when `value` is present, else nothing: keeps the optional audit fields out of the branch count. */
function present<K extends string, V>(
  key: K,
  value: V | undefined | null | ''
): Partial<Record<K, V>> {
  if (value === undefined || value === null || value === '') return {};
  return { [key]: value } as Record<K, V>;
}

/** The audit fields a finished dispatch adds to the event: the function it ran, where, and how it ended. */
function outcomeFields(
  outcome: DispatchOutcome,
  requestedMachine: string | undefined
): Partial<ExecutorAuditEvent> {
  const { result } = outcome;
  return {
    ...present('functionName', outcome.functionName),
    ...present('functionParams', outcome.functionParams),
    ...present('machineName', outcome.machineName ?? requestedMachine),
    ...present('jobId', result.jobId),
    ...present('outcome', result.state === 'running' ? 'started' : result.state),
    success: result.success,
    exitCode: result.exitCode,
    durationMs: result.durationMs,
  };
}

/** The `started` record of a mutating command, after checking the executor can record at all. */
async function recordStarted(deps: ServeDeps, event: ExecutorAuditEvent): Promise<void> {
  const capability = await deps.auth.canWriteAudit();
  if (!capability.ok) {
    throw new AuditUnavailableError(`the executor cannot record it: ${capability.reason}`);
  }
  await deps.audit?.(event);
}

/** Wait for `settled`, or answer by throwing at the window: {@link HandedBack} with a job started, else {@link WindowPassed}. */
async function withinWindow(
  settled: Promise<DispatchOutcome>,
  windowMs: number,
  job: () => { jobId: string; machine: string | undefined } | undefined
): Promise<DispatchOutcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const passed = new Promise<'passed'>((resolve) => {
    timer = setTimeout(() => resolve('passed'), windowMs);
  });
  try {
    const raced = await Promise.race([settled, passed]);
    if (raced !== 'passed') return raced;
    const started = job();
    if (started) throw new HandedBack(started.jobId, started.machine, settled);
    throw new WindowPassed(settled);
  } finally {
    clearTimeout(timer);
  }
}

/** The turn timings whose request legs a call already took. */
const LEGS_TAKEN = new WeakSet<RequestTiming>();

/** `timing` for the first call of its turn, and the same timing with no legs for every later one. */
function legsOnce(timing: RequestTiming): RequestTiming {
  if (!LEGS_TAKEN.has(timing)) {
    LEGS_TAKEN.add(timing);
    return timing;
  }
  return { ...timing, legs: [] };
}

/** The `dispatch` step of `runAiTool` for one call: audit, run against the grant's config, audit the outcome, answer within the window. */
/** One relayed event folded into the run's row: a step's start and end, or one of the run event contract's facts. */
function indexRunEvent(
  indexed: ReturnType<typeof beginRun>,
  event: Parameters<NonNullable<ReturnType<typeof beginRun>>['stepDone']>[0] & { type: string }
): void {
  if (!indexed) return;
  if (event.type === 'step_start' && event.name) indexed.step(event.name);
  if (event.type === 'step_done') indexed.stepDone(event);
  else indexed.observe(event);
}

export function dispatcher(call: DispatchCall, request: ReturnType<typeof requestOf>) {
  const { deps, handle, requestId } = call;
  const { principal } = handle;
  const startId = handle.grantId === '' ? requestId : startIdOf(handle.grantId, requestId);
  return async (run: AiToolRun): Promise<DispatchOutcome> => {
    const { entry } = run.prepared;
    const machineName = targetFrom(
      entry.machineOption,
      entry.machinePositional,
      request.params,
      request.positionals
    );
    const event = (extra: Partial<ExecutorAuditEvent>): ExecutorAuditEvent => ({
      principal,
      commandPath: entry.pathKey,
      requestId,
      ...present('machineName', machineName),
      params: request.params,
      success: true,
      exitCode: 0,
      durationMs: 0,
      destructive: entry.destructive ?? false,
      ...extra,
    });
    const recordsIntent = !!deps.audit && !isReadOnlyCommand(entry);
    if (recordsIntent) await recordStarted(deps, event({ outcome: 'started' }));
    const indexed = beginRun(call, entry.pathKey, {
      machine: machineName,
      repo: targetFrom(entry.repoOption, entry.repoPositional, request.params, request.positionals),
    });

    // The run opens with the turn's wait before this call; the page reads it once the dispatch settles, after the run's own events.
    // The request's legs (account, routing, a cold start) belong to the turn's first call alone: a later call did not wait on them again.
    const opening = call.timing ? openingSteps(legsOnce(call.timing), 'ai_turn') : [];
    for (const step of opening) indexed?.stepDone(step);
    // Every event the call relays carries a rising `seq` (run-index.ts RunStream).
    const stream = streamOf(indexed);
    let job: { jobId: string; machine: string | undefined } | undefined;
    // An agent grant's run returns its change beside the result (mcp-call-route.ts); a chat's run on the caller's
    // own slice with no stream to save it through (an AI task) refuses the change instead.
    const flush =
      call.flushIntents ??
      (handle.grantId === '' ? refuseUnsavedChange(handle.config) : () => Promise.resolve());
    const dispatched = call.busy.track(async () => {
      const outcome = await dispatchCommand({
        prepared: run.prepared,
        executor: deps.executor,
        config: handle.config,
        beforeMachineCall: flush,
        ...callerOf(deps.mode, principal),
        ...present('startedJobs', handle.startedJobs),
        telemetryOrg: telemetryOrgOf(principal),
        requestId: startId,
        ...(call.forensicsTicket ? { forensicsTicket: call.forensicsTicket } : {}),
        ...(run.background ? { background: true } : {}),
        ...present('attachWhole', call.attachWhole),
        agent: true,
        ...(isLimited(handle.scope)
          ? { limits: { machines: handle.scope.machines, repos: handle.scope.repos } }
          : {}),
        onJobStarted: (jobId, machine) => {
          job = { jobId, machine };
          // Before the id goes out, so that the connection can follow the job from there on. Its start id lets it meet no other job.
          handle.startedJobs?.add(jobId);
          indexed?.job(jobId, machine);
          call.onJobStarted?.(jobId, machine);
          run.onEvent(stream.jobStarted(jobId));
        },
        onEvent: (event) => {
          indexRunEvent(indexed, event);
          for (const out of stream.relay(event)) run.onEvent(out);
        },
      });
      // A change made after the last machine call (a settle step) is saved before the call answers.
      await flush();
      return outcome;
    });
    void dispatched.then(
      () => {
        for (const step of opening) run.onEvent(stream.stamp(step));
      },
      () => undefined
    );
    // The row ends once the dispatch settles and its store entry (if any) exists, also after the call answered a job handle; it never fails the call.
    void dispatched
      .then(
        async (outcome) => {
          // The structured result is the call's store entry, which the caller creates after the dispatch settles
          // (tool-results.ts shapeOutput): the row ends after it, and falls back to stdout when no entry exists.
          const stored = await run.stored?.catch(() => undefined);
          await indexed?.end({
            state: settledRunState(
              outcome.result,
              outcome.stdout,
              outcome.result.state === 'running'
            ),
            exitCode: outcome.result.exitCode,
            ...present('errorCode', outcome.result.errorCode),
            stdout: outcome.stdout,
            stderr: outcome.stderr,
            ...present('error', outcome.result.error),
            ...present('result', stored),
          });
        },
        (error: unknown) =>
          indexed?.end({
            state: 'failed',
            exitCode: 1,
            stderr:
              error instanceof Error ? error.message : 'The executor failed to run this command.',
          })
      )
      // A row that cannot be ended is the index's report to make, never an unhandled rejection that can take the process down.
      .catch(() => undefined);
    // The outcome is audited whenever the dispatch ends, also after the call answered a job handle; a job handed back after a `started` record is recorded by the poll that ends it.
    const audited = dispatched.then(async (outcome) => {
      if (outcome.result.state === 'running' && recordsIntent) return outcome;
      await Promise.resolve(deps.audit?.(event(outcomeFields(outcome, machineName)))).catch(
        () => undefined
      );
      return outcome;
    });
    // A rejection after the call answered early is not an unhandled one.
    audited.catch(() => undefined);
    return await withinWindow(audited, call.windowMs, () => job);
  };
}
