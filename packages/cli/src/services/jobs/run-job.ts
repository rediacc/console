/**
 * `runJob(call, steps)` and the exactly-once step runner (PLAN-detached-jobs
 * sections 16 and 18).
 *
 * A command body hands `runJob` a {@link JobCall}: something that starts the
 * job with a request id and a step plan, attaches for the attach window, and
 * answers either "finished, here is the result" or "still running". `runJob`
 * writes the ticket around it (a `starting` record before the start, `started`
 * once the job id is known), runs the steps a finished job owes, and returns
 * `finished(result)` or `pending(ticket)`. The executor wires the real start;
 * this module never touches SSH or the proxy for the start itself.
 *
 * Steps run once, whoever observes the terminal state first: `runJob` inside
 * the attach, `rdc job wait`, or the finished-while-away notice. Each observer
 * claims the steps through `renet job claim` (the {@link ClaimExec} seam), runs
 * only what it claimed, marks it done on the machine, and records `step-done`
 * on the local ticket. The config gate keeps an observer of another config
 * from running a plan that belongs to the config that started the job.
 */

import { randomUUID } from 'node:crypto';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { uncut } from '../core/closed-output.js';
import { currentRequestContext } from '../core/request-context.js';
import { type JobLog, type LogLimits, outputMissing, withLog } from './observed-log.js';
import { judgeStep, type Verdict } from './step-guards.js';
import { CLAIM_TIMING, reportClaimLeg, type StepTiming, timed } from './step-timing.js';
import {
  dueSteps,
  type PlannedStep,
  resolveStepHandler,
  type SpoolStep,
  type StepContext,
  type StepHandler,
  toSpoolSteps,
  toTicketSteps,
} from './steps.js';
import { stepNameOf } from './steps-support.js';
import { onlyShows } from './steps-that-show.js';
import type {
  OpenReason,
  Ticket,
  TicketState,
  TicketStep,
  TicketStore,
  TicketVia,
  UnreachedReason,
} from './ticket-store.js';
import {
  abandonedLine,
  ELSEWHERE_WAIT_MS,
  noteUnreached,
  reachElsewhere,
  reasonOrSilence,
  unreachedReason,
} from './unreached.js';

// --- the observation ---------------------------------------------------------

/** The config a job was started from, or the config observing it. */
export interface ConfigIdentity {
  configName?: string;
  configId?: string;
}

/** What an observer learned about a job. */
export interface ObservedJob {
  state: TicketState;
  exitCode?: number;
  finishedAt?: string;
  /** Names of marker events seen in the job's stream (renet `step_done` names). Undefined when the observer saw no stream. */
  markers?: string[];
  /** The job's reconstructed stdout, for steps that need it. */
  output?: string;
  /** The job's recorded origin (renet `job status` origin.config), when the observer read it. */
  origin?: ConfigIdentity;
  /** The output that a due step needs was not read: the machine did not give it in time, or a passer-by cannot read it. */
  unread?: Exclude<OpenReason, 'nobody'>;
}

/**
 * Steps run only for the config that started the job. Ids decide when both
 * sides carry one; otherwise names do. An origin that names no config at all
 * (a job started before origins were recorded) is not gated.
 */
export function configMatches(origin: ConfigIdentity, observer: ConfigIdentity): boolean {
  if (origin.configId && observer.configId) return origin.configId === observer.configId;
  if (origin.configName && observer.configName) return origin.configName === observer.configName;
  return !origin.configId && !origin.configName;
}

// --- the claim seam ----------------------------------------------------------

export type ClaimResultKind = 'claimed' | 'reclaimed' | 'already-claimed' | 'done';

export interface ClaimAnswer {
  name: string;
  result: ClaimResultKind;
}

interface ClaimRequest {
  machine: string;
  jobId: string;
  steps: string[];
  /** Record the steps as done instead of claiming them. */
  done?: boolean;
}

/** `renet job claim` exits with this when the job is not in the spool: the steps it owes can never run. */
export const JOB_NOT_FOUND_EXIT = 16;

/** The claim reached the machine and the job is gone from it. */
export class JobGoneError extends Error {
  constructor(jobId: string) {
    super(`Job ${jobId} is gone from the machine`);
    this.name = 'JobGoneError';
  }
}

/** `renet job claim --id <jobId> --steps a,b [--done]`, run on the job's machine. */
export type ClaimExec = (request: ClaimRequest) => Promise<ClaimAnswer[]>;

export interface StepRunnerDeps {
  claim: ClaimExec;
  /** The observing config. */
  observer: ConfigIdentity;
  /** stderr only. */
  warn(line: string): void;
  /**
   * Keep the machine's pooled SSH session open until the returned release is called, so claims and the job's own
   * session share one connection instead of each reopening it (about 3 s apiece). Optional: without it each claim
   * connects on its own. A hold never replaces a claim. `withinMs` limits how long it waits for an answer.
   */
  hold?: (machine: string, withinMs?: number) => Promise<() => void>;
  /** Handler lookup; the registry by default. */
  resolve?: (name: string) => Promise<StepHandler>;
  /** The finished job's log, for a due step that cannot do without; undefined when it cannot be read. */
  readLog?: (machine: string, jobId: string, limits?: LogLimits) => Promise<JobLog | undefined>;
  /** Whether a step may run; the guards by default. */
  judge?: typeof judgeStep;
  now?: () => number;
}

export interface StepRunReport {
  /** Ran here and recorded done. */
  ran: string[];
  /** Another observer already finished them; mirrored as done here. */
  doneElsewhere: string[];
  /** Another live observer holds the claim. */
  heldElsewhere: string[];
  /** Claimed here, but the handler or the claim failed. The claim goes stale and is retaken later. */
  failed: string[];
  /** The exit code of the first failed step that named one, for the command that waited for the job. */
  exitCode?: number;
  /** Due, but owned by another config. */
  gated: string[];
  /** Due, but not started before the budget ran out. */
  deferred: string[];
  /** Due, but nobody could be asked or a machine did not say, and the steps behind such a one. Not claimed. */
  open: string[];
  /** Why a machine could not be reached, of which nothing was said (`elsewhere`). */
  unreached?: UnreachedReason;
  /** The machine of the job itself did not answer, so nothing was asked of it. */
  noAnswer?: true;
  /** The job is gone from its machine, so what was still owed never runs. */
  abandoned?: true;
  /**
   * Wall time of the work done here, in run order: `claim` for each claim exec, then each step that ran (its handler
   * and its machine-side done marker), so a command can account for the time its steps took.
   */
  timings?: StepTiming[];
}

export function emptyStepReport(): StepRunReport {
  return {
    ran: [],
    doneElsewhere: [],
    heldElsewhere: [],
    failed: [],
    gated: [],
    deferred: [],
    open: [],
    timings: [],
  };
}

/** Steps still owed after a run: whatever another observer of this config may pick up. */
export function outstandingSteps(report: StepRunReport): string[] {
  return [...report.heldElsewhere, ...report.failed, ...report.deferred, ...report.open];
}

export interface StepRunOptions {
  /** Absolute deadline (ms since epoch). Steps not claimed by then are deferred, never abandoned mid-run. */
  deadline?: number;
  /** The command that planned these steps is running them. */
  own?: boolean;
  /** Why a step stays open is not said again. */
  brief?: boolean;
  /** Steps that only show something are left out. */
  workOnly?: boolean;
  /**
   * The running command is about another machine. That this one cannot be reached is no news of that command: it is noted on
   * the ticket and not said, and the wait for an answer is short.
   */
  elsewhere?: boolean;
}

function stepContext(
  at: { jobId: string; machine: string },
  step: TicketStep,
  job: ObservedJob,
  by: Pick<StepContext, 'own' | 'retried'>
): StepContext {
  return {
    ...at,
    params: step.params ?? {},
    state: job.state,
    output: job.output,
    finishedAt: job.finishedAt,
    ...by,
    ...(job.exitCode === undefined ? {} : { exitCode: job.exitCode }),
    ...(job.markers === undefined ? {} : { markers: job.markers }),
  };
}

/** Run one step, or say why not (step-guards.ts). False when it is not decided and stays on its ticket. */
async function runStep(
  name: string,
  ctx: StepContext,
  deps: StepRunnerDeps,
  before: Verdict = {}
): Promise<boolean> {
  const verdict = before.refusal
    ? before
    : await (deps.judge ?? judgeStep)(name, ctx, before.answered);
  if (verdict.refusal) {
    deps.warn(verdict.refusal);
    return !verdict.open;
  }
  const handler = await (deps.resolve ?? resolveStepHandler)(name);
  await handler(ctx);
  return true;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface StepSession {
  /** Whether the guard lets the step run, before the claim; undefined when it is not decided, which has been said. */
  judge(step: TicketStep): Promise<Verdict | undefined>;
  /** Claim steps; undefined when the claim exec failed (the steps are reported failed). */
  claim(names: string[]): Promise<ClaimAnswer[] | undefined>;
  /** Act on one claim answer: run what was claimed, mirror what is done, skip what is held. */
  settle(step: TicketStep, answer: ClaimAnswer | undefined, before?: Verdict): Promise<void>;
}

function openStepSession(
  store: TicketStore,
  ticket: Ticket & { jobId: string; machine: string },
  job: ObservedJob,
  deps: StepRunnerDeps,
  report: StepRunReport,
  { own, brief, elsewhere }: StepRunOptions
): StepSession {
  const { jobId, machine } = ticket;
  let gone = false;
  const leaveUnsaid = (reason: UnreachedReason) => {
    noteUnreached(store, ticket.requestId, report, reason);
  };
  /** Says an error, or notes it when it only says that the machine of another command was not reached. */
  const tell = (error: unknown, unreached = unreachedReason(error)) => {
    if (elsewhere && unreached) leaveUnsaid(unreached);
    else deps.warn(errorText(error));
  };
  const recordDone = (name: string) => store.append('step-done', ticket.requestId, { step: name });

  const context = (step: TicketStep, retried = false) =>
    stepContext({ jobId, machine }, step, job, {
      ...(own ? { own } : {}),
      ...(retried ? { retried } : {}),
    });
  const run = async (step: TicketStep, retried: boolean, before?: Verdict): Promise<boolean> => {
    try {
      if (await runStep(step.name, context(step, retried), deps, before)) return true;
      report.open.push(stepNameOf(step.name));
      return false;
    } catch (error) {
      tell(error);
      report.failed.push(stepNameOf(step.name));
      if (error instanceof CliExitError) report.exitCode ??= error.exitCode;
      return false;
    }
  };

  return {
    async judge(step) {
      const verdict: Verdict =
        outputMissing(step, job) ?? (await (deps.judge ?? judgeStep)(step.name, context(step)));
      if (!verdict.open) return verdict;
      if (elsewhere && verdict.open === 'silent') {
        // Not an open step: a command about this machine tries it at once.
        leaveUnsaid('no-answer');
        return undefined;
      }
      if (verdict.refusal && !brief) deps.warn(verdict.refusal);
      store.append('step-open', ticket.requestId, { step: step.name, open: verdict.open });
      return undefined;
    },
    async claim(names) {
      if (gone) return undefined;
      try {
        return await timed(
          report,
          CLAIM_TIMING,
          () => deps.claim({ machine, jobId, steps: names }),
          reportClaimLeg
        );
      } catch (error) {
        if (error instanceof JobGoneError) {
          // The job left the spool, so no observer can ever claim its steps: close the ticket instead of retrying forever.
          gone = true;
          report.abandoned = true;
          store.append('expired', ticket.requestId, { reason: 'gone' });
          deps.warn(abandonedLine(jobId, 'gone'));
          return undefined;
        }
        tell(error, reasonOrSilence(error));
        report.failed.push(...names.map(stepNameOf));
        return undefined;
      }
    },
    async settle(step, answer, before) {
      if (!answer) return;
      if (answer.result === 'done') {
        recordDone(step.name);
        report.doneElsewhere.push(stepNameOf(step.name));
        return;
      }
      if (answer.result === 'already-claimed') {
        report.heldElsewhere.push(stepNameOf(step.name));
        return;
      }
      const ran = await timed(report, stepNameOf(step.name), async () => {
        if (!(await run(step, answer.result === 'reclaimed', before))) return false;
        // The step ran: record it here even if the machine-side done marker fails, since every step is idempotent or keyed by job id and a stale-claim rerun changes nothing.
        try {
          await deps.claim({ machine, jobId, steps: [step.name], done: true });
        } catch (error) {
          if (!elsewhere) deps.warn(errorText(error));
        }
        return true;
      });
      if (!ran) return;
      recordDone(step.name);
      report.ran.push(stepNameOf(step.name));
    },
  };
}

/** For a command that passes by a job of its own config: how much of its time is left, which is short for another machine. */
function passingUntil(
  { workOnly, elsewhere, deadline = Number.MAX_SAFE_INTEGER }: StepRunOptions,
  { now = Date.now }: StepRunnerDeps
): (() => number) | undefined {
  if (!workOnly) return undefined;
  const end = Math.min(deadline, elsewhere ? now() + ELSEWHERE_WAIT_MS : deadline);
  return () => Math.max(0, end - now());
}

/**
 * Run the steps a ticket owes for an observed state, exactly once across
 * observers. Never throws: a step failure is reported and leaves the step
 * pending, so the next observer retakes the claim once it goes stale.
 */
export async function runTicketSteps(
  store: TicketStore,
  ticket: Ticket,
  job: ObservedJob,
  deps: StepRunnerDeps,
  options: StepRunOptions = {}
): Promise<StepRunReport> {
  const report = emptyStepReport();
  const until = passingUntil(options, deps);
  const reached = options.elsewhere ? await reachElsewhere(store, ticket, deps, report) : undefined;
  if (report.unreached) return report;
  try {
    return await runDueSteps(
      store,
      ticket,
      await withLog(ticket, job, deps, until?.()),
      deps,
      options,
      report
    );
  } finally {
    reached?.();
  }
}

async function runDueSteps(
  store: TicketStore,
  ticket: Ticket,
  job: ObservedJob,
  deps: StepRunnerDeps,
  options: StepRunOptions,
  report: StepRunReport
): Promise<StepRunReport> {
  const { jobId, machine } = ticket;
  const due = dueSteps(ticket, job.state, job.markers).filter(
    (step) => !(options.workOnly && onlyShows(step))
  );
  if (due.length === 0 || !jobId || !machine) return report;

  if (!configMatches(job.origin ?? { configName: ticket.config }, deps.observer)) {
    report.gated = due.map((s) => stepNameOf(s.name));
    return report;
  }

  const session = openStepSession(store, { ...ticket, jobId, machine }, job, deps, report, options);
  const held = holdSession(deps, ticket.via?.kind === 'proxy' ? undefined : machine);
  try {
    if (options.own && options.deadline === undefined) await settleAll(session, due);
    else await settleEach(session, due, options.deadline, deps.now ?? Date.now, report);
  } finally {
    // Not awaited: a hold whose connect hangs must not carry the call past its deadline. It releases whenever it settles.
    void held.then((release) => release());
  }
  return report;
}

/** Claim every due step in one exec, then settle each. */
async function settleAll(session: StepSession, due: TicketStep[]): Promise<void> {
  const answers = await session.claim(due.map((s) => s.name));
  if (!answers) return;
  for (const step of due) {
    await session.settle(
      step,
      answers.find((a) => a.name === step.name)
    );
  }
}

/**
 * One step at a time: under a budget, so nothing is claimed that will not be run, and for a late observer, since a guard
 * judges by what the step before has left. It judges before the claim, which cannot be given back. Behind a step that stays
 * open everything waits: what follows was planned for the time after it.
 */
async function settleEach(
  session: StepSession,
  due: TicketStep[],
  deadline: number | undefined,
  now: () => number,
  report: StepRunReport
): Promise<void> {
  for (const step of due) {
    if (deadline !== undefined && now() >= deadline) {
      report.deferred.push(stepNameOf(step.name));
      continue;
    }
    const verdict = report.open.length > 0 ? undefined : await session.judge(step);
    if (!verdict) {
      report.open.push(stepNameOf(step.name));
      continue;
    }
    const answers = await session.claim([step.name]);
    await session.settle(
      step,
      answers?.find((a) => a.name === step.name),
      verdict
    );
  }
}

/**
 * The jobs a served command of this process has handed back as a ticket. Its client goes on waiting by polls, so the poll
 * that sees the end is still that command (executor-observation.ts).
 */
const servedPlans = new Map<string, string>();
/** How long after the job's end a poll still counts as the waiting client. */
const SERVED_WAIT_MS = 15 * 60_000;

function keepServedPlan(requestId: string): void {
  const caller = currentRequestContext()?.caller;
  if (caller !== undefined) servedPlans.set(requestId, caller);
}

/**
 * Whether a poll of this process carries on the command that planned the ticket's steps: it is the caller of that command who
 * polls, not somebody else who may read the job's log. Answers true once.
 */
export function continuesServedPlan(
  requestId: string,
  finishedAt: string | undefined,
  caller: string | undefined
): boolean {
  if (caller === undefined || servedPlans.get(requestId) !== caller) return false;
  servedPlans.delete(requestId);
  return Date.now() - Date.parse(finishedAt ?? '') < SERVED_WAIT_MS;
}

// --- runJob ------------------------------------------------------------------

/** What the call's start receives: the request id to dedupe on and the `--steps` plan. */
interface JobStartRequest {
  requestId: string;
  /** Empty when the command plans no steps; then `--steps` is omitted. */
  steps: SpoolStep[];
}

export type JobStartOutcome<R> =
  | { kind: 'finished'; jobId: string; result: R; job: ObservedJob; lastSeenLine?: number }
  | {
      kind: 'pending';
      /** Absent when the start's answer was lost; `rdc job wait` resolves it through the request id. */
      jobId?: string;
      /** What the attach saw before the window closed (markers fire their steps now). */
      job?: ObservedJob;
      lastSeenLine?: number;
    };

/** "Start a job and observe it", supplied by the executor. */
export interface JobCall<R> {
  verb: string;
  function: string;
  machine: string;
  repo?: string;
  via?: TicketVia;
  start(request: JobStartRequest): Promise<JobStartOutcome<R>>;
}

export type RunJobResult<R> =
  | { kind: 'finished'; result: R; jobId: string; ticket: Ticket; steps: StepRunReport }
  | { kind: 'pending'; ticket: Ticket; steps: StepRunReport };

export interface RunJobDeps {
  store: TicketStore;
  steps: StepRunnerDeps;
  mintRequestId?: () => string;
  now?: () => Date;
}

function requireTicket(store: TicketStore, requestId: string): Ticket {
  const ticket = store.tickets().find((t) => t.requestId === requestId);
  if (!ticket) throw new Error(`The job ticket ${requestId} vanished from the store.`);
  return ticket;
}

/** Run the due steps of a finished call that never became a job: no claim, since no other observer can see it. */
async function runUnspooledSteps(
  store: TicketStore,
  ticket: Ticket,
  job: ObservedJob,
  deps: RunJobDeps
): Promise<StepRunReport> {
  const report = emptyStepReport();
  for (const step of dueSteps(ticket, job.state, job.markers)) {
    try {
      const at = { jobId: '', machine: ticket.machine ?? '' };
      const ctx = stepContext(at, step, job, { own: true });
      await timed(report, stepNameOf(step.name), () => runStep(step.name, ctx, deps.steps));
      store.append('step-done', ticket.requestId, { step: step.name });
      report.ran.push(stepNameOf(step.name));
    } catch (error) {
      deps.steps.warn(errorText(error));
      report.failed.push(stepNameOf(step.name));
    }
  }
  return report;
}

/**
 * A retried start attaches to the job the first start made and renet keeps that start's params and steps, so the ticket
 * keeps its plan too: the retry's own may carry ids minted afresh (a commit guid). A start that was refused made no
 * job, so the retry's plan stands.
 */
function keepsFirstPlan(store: TicketStore, requestId: string): boolean {
  const prior = store.tickets().find((t) => t.requestId === requestId);
  return prior !== undefined && (prior.jobId !== undefined || !prior.acknowledged);
}

const NO_RELEASE = (): void => undefined;

/**
 * Start holding the machine's pooled session. Not awaited by the caller, so the connect overlaps the call's own and
 * shares its pool entry. A failed hold is no hold: the call and each claim connect and report for themselves.
 */
function holdSession(deps: StepRunnerDeps, machine: string | undefined): Promise<() => void> {
  if (!(deps.hold && machine)) return Promise.resolve(NO_RELEASE);
  return deps.hold(machine).catch(() => NO_RELEASE);
}

/**
 * Run a job and its due steps. The machine's SSH session is held from before the start until the steps are settled,
 * so the claims that follow a finished job reuse it. Only an SSH-reached job holds one: a proxied job's machine is
 * not ours to connect to. It is uncut: a command that ended with its reader would leave a ticket nobody owes anything.
 */
export function runJob<R>(
  call: JobCall<R>,
  steps: PlannedStep[],
  deps: RunJobDeps
): Promise<RunJobResult<R>> {
  return uncut(async () => {
    const held = holdSession(deps.steps, call.via?.kind === 'proxy' ? undefined : call.machine);
    try {
      return await runJobHeld(call, steps, deps);
    } finally {
      (await held)();
    }
  });
}

async function runJobHeld<R>(
  call: JobCall<R>,
  steps: PlannedStep[],
  deps: RunJobDeps
): Promise<RunJobResult<R>> {
  const { store } = deps;
  const requestId = (deps.mintRequestId ?? randomUUID)();
  const startedAt = (deps.now ?? (() => new Date()))().toISOString();

  const plan = keepsFirstPlan(store, requestId) ? {} : { steps: toTicketSteps(steps) };

  store.append('starting', requestId, {
    verb: call.verb,
    function: call.function,
    machine: call.machine,
    repo: call.repo,
    via: call.via ?? { kind: 'ssh' },
    startedAt,
    ...plan,
  });

  const outcome = await call.start({ requestId, steps: toSpoolSteps(steps) });
  if (outcome.jobId) {
    store.append('started', requestId, {
      jobId: outcome.jobId,
      lastSeenLine: outcome.lastSeenLine,
    });
  }

  if (outcome.kind === 'pending') {
    let report = emptyStepReport();
    if (outcome.job) {
      // A marker seen inside the window fires its step now; the terminal steps wait for whoever sees the end.
      report = await runTicketSteps(
        store,
        requireTicket(store, requestId),
        outcome.job,
        deps.steps,
        { own: true }
      );
    }
    keepServedPlan(requestId);
    return { kind: 'pending', ticket: requireTicket(store, requestId), steps: report };
  }

  store.append('finished', requestId, {
    state: outcome.job.state,
    exitCode: outcome.job.exitCode,
    finishedAt: outcome.job.finishedAt,
  });
  const finishedTicket = requireTicket(store, requestId);
  // A call that ran outside a job (a section 24 exemption) has no spool to claim against and no other observer: its steps run here, once.
  const report = outcome.jobId
    ? await runTicketSteps(store, finishedTicket, outcome.job, deps.steps, { own: true })
    : await runUnspooledSteps(store, finishedTicket, outcome.job, deps);
  // The command reports its own result, so the notice has nothing to announce; a step another observer still holds keeps the ticket visible.
  if (outstandingSteps(report).length === 0) store.append('acknowledged', requestId);
  return {
    kind: 'finished',
    result: outcome.result,
    jobId: outcome.jobId,
    ticket: requireTicket(store, requestId),
    steps: report,
  };
}
