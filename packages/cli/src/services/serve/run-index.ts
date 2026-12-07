/**
 * The executor's run recorder (agent/plans/PLAN-console-run-index.md D3, D4).
 *
 * Every command the executor dispatches posts its life to the account server's run index:
 * `start` after authorize, `progress` at most every 15 s (the last step), `job` when the dispatch
 * hands off to a detached job, and `end` with the exit and error code. The run's structured result and
 * output tail are sealed into one object under its result scope key and uploaded once when the run
 * ends (the account server never reads command output). Events of one run are
 * delivered in order and carry a rising `seq`; the route keeps the highest. Delivery retries twice
 * and never fails or delays the command: every failure is reported to `onFailure` and dropped. A
 * result or argument object that fails to seal is reported the same way and its event goes without it.
 *
 * Every live run renews its row (a heartbeat, {@link RUN_HEARTBEAT_MS}): the account server
 * believes a `running` or `detached` row only under that lease and shows a row whose renewals
 * stopped as `lost` (private/account/src/services/lease.ts CONSOLE_RUN_LEASE, 10 minutes). So a
 * run of a process that died (the container restarted on a proxy deploy) closes by itself.
 *
 * A detached run is followed by this process, not only by the client: `followJob` reads the job
 * every {@link FOLLOW_INTERVAL_MS} and posts its end once it is terminal, so a run whose client left
 * still ends (operator report 2026-11-30: three `machine status` runs stayed `detached` for five
 * days). A terminal client poll (`endJob`) ends it the same way, once. A run that cannot be
 * followed any more (its session is gone) or that outlives {@link MAX_FOLLOW_MS} stops renewing,
 * and its lease lapses to `lost`.
 *
 * A run also keeps its timed steps (agent/plans/PLAN-console-run-timings.md Design 2): each
 * `step_done` the dispatch streams, or a client poll of its detached job reads, is folded into a
 * bounded list of names, durations and a detail flag, and the event that ends the run carries it.
 * No extra event is posted for them, and the detail text never leaves this process.
 */

import { randomUUID } from 'node:crypto';
import { getCommand } from '@rediacc/shared/cli-contract';
import { maskParams } from '@rediacc/shared/cli-contract/mask';
import { isWarningsOnlyRun } from '@rediacc/shared/cli-contract/run-outcome';
import {
  allowRunData,
  boundRunSteps,
  MAX_RUN_DATA_KEYS,
  MAX_RUN_STEPS,
  type RawRunStep,
  type RunData,
  type RunDataPolicy,
  RunDataSchema,
  type RunLeftBehind,
  RunLeftBehindSchema,
  type RunStep,
  type WireEvent,
} from '@rediacc/shared/cli-contract/wire';
import { RUN_RESULT_MAX_BYTES, sealRunResult } from '@rediacc/shared/config-crypto/run-result';
import { sealRunArgs } from '@rediacc/shared/config-crypto/run-tail';
import { deadlineFetch } from './account-fetch.js';
import type { SessionPrincipal } from './sessions.js';

/** The place an index row is booked to when the record names none. */
const DEFAULT_PLACE = 'machine';

/** Where the executor posts run events, relative to the account server. */
const RUN_EVENTS_PATH = '/account/api/v1/console/runs/events';

/** The least time between two progress events of one run. */
export const PROGRESS_INTERVAL_MS = 15_000;

/** Deliveries per event: the first attempt and two retries. */
export const RUN_EVENT_ATTEMPTS = 3;

/** Detached runs remembered for a terminal poll. */
const MAX_DETACHED = 1000;

/** How often a live run renews its row; the account lease (10 min) holds ten of these. */
export const RUN_HEARTBEAT_MS = 60_000;

/** How often this process reads a detached run's job. */
export const FOLLOW_INTERVAL_MS = 15_000;

/** How long this process follows one detached run before it lets the lease lapse. */
export const MAX_FOLLOW_MS = 6 * 60 * 60_000;

/** What one read of a detached run's job found. */
export type JobFollow =
  | { state: 'running' }
  | { state: 'succeeded' | 'failed' | 'cancelled'; exitCode?: number }
  /** The job can no longer be read by this process (its session is gone). */
  | 'unfollowable';

/**
 * `warnings`: the command exited non-zero only because its result reports warnings
 * (`isWarningsOnlyRun`), so the run reads as warnings, not as a red failure (worklist 3b7bc3fd).
 */
type RunState = 'running' | 'detached' | 'succeeded' | 'warnings' | 'failed' | 'cancelled';

/**
 * The state a settled dispatch ends its row in, read from the result and what the command printed;
 * `detached` when the dispatch handed its job back.
 */
export function settledRunState(
  result: { state?: string; success: boolean; exitCode?: number },
  stdout: string | undefined,
  detached: boolean
): 'detached' | 'cancelled' | 'succeeded' | 'warnings' | 'failed' {
  if (detached) return 'detached';
  if (result.state === 'cancelled') return 'cancelled';
  if (result.success) return 'succeeded';
  return isWarningsOnlyRun(stdout, result.exitCode) ? 'warnings' : 'failed';
}

interface RunBegin {
  principal: SessionPrincipal;
  /** The command request's id; one is minted when the request carried none. */
  runId?: string;
  pathKey: string;
  machine?: string;
  repo?: string;
  /**
   * The run's tail scope key (shared config-crypto scoped-keys.ts), read when the tail is sealed and
   * never held by the recorder: the key the client sealed beside the request, for this run's scope.
   */
  tailKey?: () => Promise<Uint8Array | undefined>;
  /**
   * The run's result scope key and the CEK generation it was derived under (shared config-crypto
   * scoped-keys.ts `deriveRunResultScopeKey`), read when the run ends and never held by the recorder.
   * Without it the run uploads no result object.
   */
  resultKey?: () => Promise<{ key: Uint8Array; cekGeneration: number } | undefined>;
  /**
   * The command's arguments as the request carried them (PLAN-ui-findings-docs-proof D11). They are
   * masked here by the contract (a secret becomes MASKED), capped at 1 KiB, sealed under the run's
   * tail key and sent with the first event only; a run with no tail key stores none.
   */
  args?: { positionals?: Record<string, unknown>; params?: Record<string, unknown> };
  /** Read the job a detached run handed off to; absent, only a client poll ends the run. A throw is a transient failure. */
  followJob?: (jobId: string, machine: string | undefined) => Promise<JobFollow>;
  /**
   * The epoch milliseconds every step's start is measured from (request-timing.ts): the account
   * server's receipt of the request when the request said how long the account and routing legs
   * took, else the run's own start.
   */
  originMs?: number;
  /** The overlay's `run_data` allowlist and sensitive keys (PLAN-run-animations D3); absent, no `run_data` is kept. */
  dataPolicy?: RunDataPolicy;
  /** The overlay's step keys for the command, relayed as `run_planned` when renet sends no plan. */
  planned?: readonly string[];
}

/** One run event the recorder folds: the wire event's fields, `type` as the wire names it. */
export type RunObservedEvent = { type: string } & Partial<Omit<WireEvent, 'type'>>;

/** The event types that mean the run has started its steps, so a missing plan is due. */
const STEP_EVENT_TYPES = new Set(['step_start', 'step_done', 'step_progress', 'step_retry']);

/**
 * One request's relayed event stream (PLAN-run-animations D3, RA8): the executor stamps `seq`,
 * monotonic per request, on every event it relays, as it stamps `started_at_ms`; it emits
 * `run_cancellable` when the job starts (the job model is the cancel path), and, when renet sent no
 * `run_planned`, the overlay's step keys before the first step event. A client poll that resumes the
 * run stamps its lines from a base past every streamed `seq`, rising with the line, so the sequence
 * never rewinds and a replayed poll stamps the same line the same way.
 */
export class RunStream {
  private seq = 0;
  private plannedSeen: boolean;
  private pollBase: number | undefined;

  /** `planned`: the overlay's step keys for the command, the fallback plan; none, no fallback. */
  constructor(private readonly planned: readonly string[] = []) {
    this.plannedSeen = planned.length === 0;
  }

  /** The next `seq` this stream stamps. */
  get next(): number {
    return this.seq;
  }

  /** One event stamped with the next `seq`; for the executor's own legs, which never need a plan. */
  stamp(event: WireEvent): WireEvent {
    return { ...event, seq: this.seq++ };
  }

  /** One relayed event, stamped, preceded by the fallback `run_planned` when it is the first step event and renet sent no plan. */
  relay(event: WireEvent): WireEvent[] {
    const out: WireEvent[] = [];
    if (event.type === 'run_planned') {
      this.plannedSeen = true;
    } else if (!this.plannedSeen && STEP_EVENT_TYPES.has(event.type)) {
      this.plannedSeen = true;
      out.push(this.stamp({ type: 'run_planned', steps: [...this.planned] }));
    }
    out.push(this.stamp(event));
    return out;
  }

  /** The `run_cancellable` event for a job that just started. */
  jobStarted(jobId: string): WireEvent {
    return this.stamp({ type: 'run_cancellable', cancellable: true, job_id: jobId });
  }

  /** A poll's lines stamped past everything streamed, rising with the line. */
  polled<T extends { line: number; event: WireEvent }>(entries: readonly T[]): T[] {
    this.pollBase ??= this.seq;
    const base = this.pollBase;
    return entries.map((entry) => ({
      ...entry,
      event: { ...entry.event, seq: base + entry.line + 1 },
    }));
  }
}

/** A step report as the dispatch relays it: renet's fields, with its start on the executor's clock. */
export type RunStepReport = RawRunStep & { started_at_ms?: number };

interface RunOutcome {
  state: Exclude<RunState, 'running'>;
  exitCode?: number;
  errorCode?: string;
  /** What the command printed; the last 8 KiB of both are sealed into the result object's tail. */
  stdout?: string;
  stderr?: string;
  /** The structured result when it differs from stdout; absent, stdout is the result. */
  result?: string;
}

interface RunHandle {
  readonly runId: string;
  /** A step began; reported by the next progress event. */
  step(name: string): void;
  /** A step finished; its name, duration, start and place ride the event that ends the run. */
  stepDone(report: RunStepReport): void;
  /** The dispatch became a detached job. */
  job(jobId: string, machine?: string): void;
  /** One run event of the run event contract (`step_progress`, `step_retry`, `run_data`, `left_behind`) folded into the row, within bounds. */
  observe(event: RunObservedEvent): void;
  /** The run's relayed stream: `seq` stamping, `run_cancellable` and the planned-steps fallback. */
  readonly stream: RunStream;
  /** The dispatch finished. Resolves once the event was delivered or given up on; never rejects. */
  end(outcome: RunOutcome): Promise<void>;
}

export interface RunIndex {
  begin(run: RunBegin): RunHandle;
  /** A client poll of `jobId` read these events: the detached run it belongs to keeps their steps. */
  jobEvents(
    jobId: string,
    events: Iterable<{ type: string } & RunStepReport & RunObservedEvent>
  ): void;
  /**
   * The events of a poll of `jobId`, stamped with a `seq` that continues the run's stream and rises with
   * the line, so a resumed run never rewinds. A job whose run just ended keeps its stream, so the
   * terminal poll continues it; a job no run remembers is stamped from a fresh stream, rising with the line.
   */
  stampPolled(
    jobId: string,
    entries: readonly { line: number; event: WireEvent }[]
  ): { line: number; event: WireEvent }[];
  /** A terminal poll observed `jobId`: post the end of the detached run it belongs to, once. */
  endJob(
    jobId: string,
    outcome: Pick<RunOutcome, 'state' | 'exitCode' | 'errorCode'>
  ): Promise<void>;
}

export interface RunIndexOptions {
  accountUrl: string;
  executorToken: string;
  fetchImpl?: typeof globalThis.fetch;
  now?: () => number;
  progressIntervalMs?: number;
  heartbeatMs?: number;
  followIntervalMs?: number;
  maxFollowMs?: number;
  /**
   * The overlay's facts for a command (PLAN-run-animations D2): its step keys, relayed as `run_planned`
   * when renet sends none, and its `run_data` allowlist. A run that names its own wins.
   */
  overlayFor?: (
    pathKey: string
  ) => { planned?: readonly string[]; dataPolicy?: RunDataPolicy } | undefined;
  /** Called for an event that was not delivered, or whose sealed result or arguments failed to seal and were left out. */
  onFailure?: (reason: string, event: { runId: string; state: RunState; seq: number }) => void;
}

interface RunEvent {
  runId: string;
  seq: number;
  state: RunState;
  pathKey: string;
  startedAt: string;
  machine?: string;
  repo?: string;
  jobId?: string;
  exitCode?: number;
  errorCode?: string;
  lastStep?: string;
  endedAt?: string;
  steps?: RunStep[];
  /** The real values the run reported, at most 16 keys (PLAN-run-animations D4); progress and end events only. */
  data?: RunData;
  /** What a failed or cancelled run left behind; progress and end events only. */
  leftBehind?: RunLeftBehind;
  /** The sealed, masked arguments; the first event only. */
  argsSealed?: string;
  onBehalfOfTokenId?: string;
}

type EventBase = Omit<RunEvent, 'seq' | 'state'>;

/** The shipping side shared by every run: one delivery with retries, never throwing. */
class Shipper {
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly url: string;

  constructor(private readonly options: RunIndexOptions) {
    this.fetchImpl = deadlineFetch(options.fetchImpl ?? globalThis.fetch);
    this.url = `${options.accountUrl.replace(/\/+$/, '')}${RUN_EVENTS_PATH}`;
  }

  /** One attempt: undefined when accepted, else why not and whether a retry could help. */
  private async attempt(
    body: string,
    target: { url?: string; method?: string; contentType?: string } = {}
  ): Promise<{ reason: string; retry: boolean } | undefined> {
    try {
      const response = await this.fetchImpl(target.url ?? this.url, {
        method: target.method ?? 'POST',
        headers: {
          authorization: `Bearer ${this.options.executorToken}`,
          'content-type': target.contentType ?? 'application/json',
        },
        body,
      });
      if (response.ok) return undefined;
      return {
        reason: `the account server answered ${response.status}`,
        retry: response.status >= 500 || response.status === 429,
      };
    } catch (error) {
      return { reason: error instanceof Error ? error.message : String(error), retry: true };
    }
  }

  async deliver(event: RunEvent): Promise<void> {
    const body = JSON.stringify(event);
    let failed: { reason: string; retry: boolean } | undefined;
    for (let attempt = 1; attempt <= RUN_EVENT_ATTEMPTS; attempt++) {
      failed = await this.attempt(body);
      if (!failed?.retry) break;
    }
    if (failed) this.report(failed.reason, event);
  }

  /** Upload a run's sealed result object (the account's `PUT .../runs/:id/result`), retried like an event; never throws. */
  async upload(
    event: Pick<RunEvent, 'runId' | 'state' | 'seq' | 'onBehalfOfTokenId'>,
    sealed: string,
    partial: boolean
  ): Promise<void> {
    const query = new URLSearchParams();
    if (event.onBehalfOfTokenId) query.set('onBehalfOfTokenId', event.onBehalfOfTokenId);
    if (partial) query.set('partial', '1');
    const suffix = query.size > 0 ? `?${query.toString()}` : '';
    const url = `${this.url.replace(/\/events$/, '')}/${encodeURIComponent(event.runId)}/result${suffix}`;
    let failed: { reason: string; retry: boolean } | undefined;
    for (let attempt = 1; attempt <= RUN_EVENT_ATTEMPTS; attempt++) {
      failed = await this.attempt(sealed, {
        url,
        method: 'PUT',
        contentType: 'text/plain',
      });
      if (!failed?.retry) break;
    }
    if (failed) this.report(`uploading its result failed: ${failed.reason}`, event);
  }

  report(reason: string, event: Pick<RunEvent, 'runId' | 'state' | 'seq'>): void {
    try {
      this.options.onFailure?.(reason, { runId: event.runId, state: event.state, seq: event.seq });
    } catch {
      // A reporter that throws must not reach the command.
    }
  }
}

/** One run's event stream: in-order delivery, rising seq, throttled progress. */
class Run implements RunHandle {
  readonly runId: string;
  private seq = 0;
  private chain: Promise<void> = Promise.resolve();
  private lastProgressAt: number;
  private lastStepSent: string | undefined;
  private pendingStep: string | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private phase: 'live' | 'detached' | 'ended' = 'live';
  private jobId: string | undefined;
  private heartbeat: ReturnType<typeof setInterval> | undefined;
  private follower: ReturnType<typeof setTimeout> | undefined;
  private steps: RunStep[] = [];
  readonly stream: RunStream;
  /** The latest `bytes_total` and the retry count of each step, kept until its `step_done` folds them. */
  private readonly progressBytes = new Map<string, number>();
  private readonly retryCounts = new Map<string, number>();
  private readonly data = new Map<string, string>();
  private leftBehind: RunLeftBehind | undefined;

  constructor(
    private readonly shipper: Shipper,
    private readonly base: EventBase,
    private readonly begun: RunBegin,
    private readonly clock: RunClock,
    private readonly registry: {
      remember: (jobId: string, run: Run) => void;
      forget: (jobId: string, run: Run) => void;
    }
  ) {
    this.runId = base.runId;
    this.stream = new RunStream(begun.planned);
    this.lastProgressAt = clock.now();
    void this.postFirst();
    this.heartbeat = setInterval(() => this.renew(), clock.heartbeat);
    this.heartbeat.unref?.();
  }

  /** Renew the row's lease with the state it holds; no new fields. */
  private renew(): void {
    if (this.phase === 'ended') return this.stopRenewing();
    void this.post(this.phase === 'detached' ? 'detached' : 'running');
  }

  private stopRenewing(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.follower) clearTimeout(this.follower);
    this.heartbeat = undefined;
    this.follower = undefined;
  }

  /** Stop renewing and following: the account lease lapses the row to `lost`. */
  abandon(): void {
    this.stopRenewing();
    this.phase = 'ended';
    if (this.jobId) this.registry.forget(this.jobId, this);
  }

  /** Read the job until it is terminal, the follow budget runs out or it cannot be read. */
  private follow(jobId: string, since: number): void {
    if (!this.begun.followJob) return;
    const tick = async () => {
      this.follower = undefined;
      if (this.phase !== 'detached') return;
      if (this.clock.now() - since > this.clock.maxFollow) return this.abandon();
      if (await this.settle(jobId, await this.readJob(jobId))) return;
      schedule();
    };
    const schedule = () => {
      this.follower = setTimeout(() => void tick(), this.clock.follow);
      this.follower.unref?.();
    };
    schedule();
  }

  /** Act on one read; true once the follow is over (ended elsewhere, ended here, or abandoned). */
  private async settle(jobId: string, seen: JobFollow | undefined): Promise<boolean> {
    if (this.phase !== 'detached') return true;
    if (seen === 'unfollowable') {
      this.abandon();
      return true;
    }
    if (!seen || seen.state === 'running') return false;
    this.registry.forget(jobId, this);
    await this.endFromPoll(seen);
    return true;
  }

  /** One read of the job; undefined for a transient failure, read again next tick. */
  private async readJob(jobId: string): Promise<JobFollow | undefined> {
    try {
      return await this.begun.followJob?.(jobId, this.base.machine);
    } catch {
      return undefined;
    }
  }

  /** The opening event, carrying the sealed arguments; the seal is awaited inside the chain, so the order holds. */
  private postFirst(): Promise<void> {
    const seq = this.seq++;
    this.chain = this.chain.then(async () => {
      const argsSealed = await this.sealedArgs(seq);
      await this.shipper.deliver({
        ...this.base,
        seq,
        state: 'running',
        ...(argsSealed ? { argsSealed } : {}),
      });
    });
    return this.chain;
  }

  /** The run's masked arguments sealed under its tail key; undefined when it has none, no key, or the seal failed (reported). */
  private async sealedArgs(seq: number): Promise<string | undefined> {
    const { args, tailKey, pathKey } = { ...this.begun, pathKey: this.base.pathKey };
    if (!args || !tailKey) return undefined;
    try {
      const key = await tailKey();
      if (!key) return undefined;
      const entry = getCommand(pathKey);
      return await sealRunArgs(key, this.begun.principal.orgId, this.runId, {
        ...(args.positionals ? { positionals: maskParams(entry, args.positionals) } : {}),
        ...(args.params ? { params: maskParams(entry, args.params) } : {}),
      });
    } catch (error) {
      this.reportSealFailure('arguments', error, { state: 'running', seq });
      return undefined;
    }
  }

  /** A part that failed to seal is left out of its event, never sent in the clear, and reported. */
  private reportSealFailure(
    part: 'arguments' | 'result',
    error: unknown,
    event: { state: RunState; seq: number }
  ): void {
    const message = error instanceof Error ? error.message : String(error);
    this.shipper.report(`sealing its ${part} failed (left out of the event): ${message}`, {
      runId: this.runId,
      ...event,
    });
  }

  /** Queue one event behind the run's earlier ones; the sequence number is taken here, in order. */
  post(state: RunState, extra: Partial<RunEvent> = {}): Promise<void> {
    const event: RunEvent = { ...this.base, seq: this.seq++, state, ...extra };
    this.chain = this.chain.then(() => this.shipper.deliver(event));
    return this.chain;
  }

  step(name: string): void {
    if (this.phase !== 'live' || name === this.lastStepSent) return;
    this.pendingStep = name;
    const wait = this.lastProgressAt + this.clock.interval - this.clock.now();
    if (wait <= 0) {
      this.flushProgress();
    } else if (!this.timer) {
      this.timer = setTimeout(() => this.flushProgress(), wait);
      this.timer.unref?.();
    }
  }

  private flushProgress(): void {
    // A step that flushes overdue progress while its timer is still pending must cancel that timer, or it later posts a second progress event inside the interval.
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    if (this.phase !== 'live' || this.pendingStep === undefined) return;
    this.lastStepSent = this.pendingStep;
    this.pendingStep = undefined;
    this.lastProgressAt = this.clock.now();
    void this.post('running', { lastStep: this.lastStepSent, ...this.richFields() });
  }

  stepDone(report: RunStepReport): void {
    if (this.phase === 'ended') return;
    // Folded as it arrives, so a run of many steps holds at most the bound, never every report.
    this.steps = boundRunSteps([...this.keptReports(), this.placed(report)]);
  }

  /** The stored steps as the reports they were folded from, so a later report folds over them. */
  private keptReports(): RawRunStep[] {
    return this.steps.map((step) => ({
      name: step.name,
      duration_ms: step.durationMs,
      ...(step.detail ? { detail: 'flag' } : {}),
      ...(step.startedAtMs === undefined ? {} : { start_offset_ms: step.startedAtMs }),
      ...(step.place ? { place: step.place } : {}),
      ...outcomeReport(step),
    }));
  }

  /**
   * The report with its start as an offset from the run's origin (from the executor's stamp when
   * it has one, else the end it was seen at less its duration: a detached job's polled step) and
   * its place.
   */
  private placed(report: RunStepReport): RawRunStep {
    const { started_at_ms: stamped, ...rest } = report;
    const origin = this.begun.originMs ?? Date.parse(this.base.startedAt);
    const duration = typeof report.duration_ms === 'number' ? report.duration_ms : 0;
    const start = typeof stamped === 'number' ? stamped : this.clock.now() - duration;
    // A step that names no place is renet's, on the machine.
    const name = rest.name?.trim() ?? '';
    const bytes = this.progressBytes.get(name);
    const retries = this.retryCounts.get(name);
    return {
      ...rest,
      place: rest.place ?? DEFAULT_PLACE,
      start_offset_ms: Math.max(0, start - origin),
      ...(rest.bytes_total === undefined && bytes !== undefined ? { bytes_total: bytes } : {}),
      ...(rest.retries === undefined && retries !== undefined ? { retries } : {}),
    };
  }

  observe(event: RunObservedEvent): void {
    if (this.phase === 'ended') return;
    switch (event.type) {
      case 'step_progress':
        return this.noteProgress(event);
      case 'step_retry':
        return this.noteRetry(event);
      case 'run_data':
        return this.noteData(event);
      case 'left_behind':
        return this.noteLeftBehind(event);
      default:
    }
  }

  /** The latest `bytes_total` of a step; the table holds at most the step bound, never one entry per event. */
  private noteProgress(event: RunObservedEvent): void {
    const name = event.name?.trim();
    const total = event.bytes_total;
    if (!name || typeof total !== 'number' || !Number.isFinite(total) || total < 0) return;
    if (!this.progressBytes.has(name) && this.progressBytes.size >= MAX_RUN_STEPS) return;
    this.progressBytes.set(name, total);
  }

  private noteRetry(event: RunObservedEvent): void {
    const name = event.name?.trim();
    if (!name) return;
    if (!this.retryCounts.has(name) && this.retryCounts.size >= MAX_RUN_STEPS) return;
    this.retryCounts.set(name, (this.retryCounts.get(name) ?? 0) + 1);
  }

  /** A `run_data` value under an allowlisted key, a sensitive one masked; the row keeps the first keys up to its bound. */
  private noteData(event: RunObservedEvent): void {
    const policy = this.begun.dataPolicy;
    if (!policy) return;
    const allowed = allowRunData(event as WireEvent, policy);
    if (allowed?.key === undefined || allowed.value === undefined) return;
    if (!this.data.has(allowed.key) && this.data.size >= MAX_RUN_DATA_KEYS) return;
    this.data.set(allowed.key, String(allowed.value));
  }

  private noteLeftBehind(event: RunObservedEvent): void {
    const parsed = RunLeftBehindSchema.safeParse({
      checked: event.checked,
      items: event.items ?? [],
      ...(event.cleanup === undefined ? {} : { cleanup: event.cleanup }),
    });
    if (parsed.success) this.leftBehind = parsed.data;
  }

  /** The `data` and `leftBehind` fields of a progress or end event, each cut to its bounds; nothing when the run reported none. */
  private richFields(): Partial<RunEvent> {
    return {
      ...(this.data.size > 0 ? { data: RunDataSchema.parse(Object.fromEntries(this.data)) } : {}),
      ...(this.leftBehind ? { leftBehind: this.leftBehind } : {}),
    };
  }

  /** The bounded steps seen so far, as an event field; nothing when none finished. */
  private stepsField(): Partial<RunEvent> {
    return this.steps.length > 0 ? { steps: [...this.steps] } : {};
  }

  job(id: string, machine?: string): void {
    if (this.phase !== 'live') return;
    this.jobId = id;
    this.base.jobId = id;
    if (machine) this.base.machine = machine;
    void this.post('running');
  }

  /**
   * The run's result and output tail sealed into one object under its result scope key, with whether
   * the result was cut; undefined when there is nothing to keep, no key, or the seal failed (reported).
   */
  private async sealedResult(
    outcome: RunOutcome
  ): Promise<{ sealed: string; partial: boolean } | undefined> {
    const tail = [outcome.stdout, outcome.stderr].filter(Boolean).join('\n');
    const result = outcome.result ?? outcome.stdout ?? null;
    if (!this.begun.resultKey || (tail === '' && !result)) return undefined;
    try {
      const granted = await this.begun.resultKey();
      if (!granted) return undefined;
      const sealed = await sealRunResult(
        granted.key,
        {
          orgId: this.begun.principal.orgId,
          runId: this.runId,
          cekGeneration: granted.cekGeneration,
        },
        { result: result === '' ? null : result, tail }
      );
      return {
        sealed,
        partial: result !== null && new TextEncoder().encode(result).length > RUN_RESULT_MAX_BYTES,
      };
    } catch (error) {
      // The event that carries the end is posted right after this returns, so it takes `this.seq`.
      this.reportSealFailure('result', error, { state: outcome.state, seq: this.seq });
      return undefined;
    }
  }

  async end(outcome: RunOutcome): Promise<void> {
    if (this.phase !== 'live') return;
    const terminal = outcome.state !== 'detached';
    if (terminal) {
      this.phase = 'ended';
      this.stopRenewing();
    } else if (this.jobId) {
      this.phase = 'detached';
    } else {
      // Detached with no job to follow or poll: nothing can end it, so the lease is left to lapse.
      this.phase = 'ended';
      this.stopRenewing();
    }
    this.stopProgress();
    const object = terminal ? await this.sealedResult(outcome) : undefined;
    let sent = this.post(outcome.state, {
      ...closing(outcome),
      ...(terminal ? { endedAt: new Date(this.clock.now()).toISOString() } : {}),
      ...this.stepsField(),
      ...this.richFields(),
    });
    if (object) {
      // One object, uploaded once the end event made the row; its failure never fails the run.
      const event = {
        runId: this.runId,
        state: outcome.state,
        seq: this.seq - 1,
        ...this.onBehalf(),
      };
      this.chain = this.chain.then(() => this.shipper.upload(event, object.sealed, object.partial));
      sent = this.chain;
    }
    if (this.phase === 'detached' && this.jobId) {
      this.registry.remember(this.jobId, this);
      this.follow(this.jobId, this.clock.now());
    }
    await sent;
  }

  private onBehalf(): { onBehalfOfTokenId?: string } {
    return this.base.onBehalfOfTokenId ? { onBehalfOfTokenId: this.base.onBehalfOfTokenId } : {};
  }

  /** The terminal poll's end for a detached run, from a client poll or this process's own follow. */
  endFromPoll(outcome: Pick<RunOutcome, 'state' | 'exitCode' | 'errorCode'>): Promise<void> {
    this.phase = 'ended';
    this.stopRenewing();
    return this.post(outcome.state, {
      ...closing(outcome),
      endedAt: new Date(this.clock.now()).toISOString(),
      ...this.stepsField(),
      ...this.richFields(),
    });
  }

  private stopProgress(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.pendingStep = undefined;
  }
}

interface RunClock {
  now: () => number;
  /** The least time between two progress events. */
  interval: number;
  heartbeat: number;
  follow: number;
  maxFollow: number;
}

/** The exit and error code an event carries, when known. */
function closing(outcome: Pick<RunOutcome, 'exitCode' | 'errorCode'>): Partial<RunEvent> {
  return {
    ...(outcome.exitCode === undefined ? {} : { exitCode: outcome.exitCode }),
    ...(outcome.errorCode ? { errorCode: outcome.errorCode } : {}),
  };
}

/** The failure and transfer facts of a stored step as the report fields they were folded from. */
function outcomeReport(step: RunStep): Partial<RawRunStep> {
  return {
    ...(step.errorCode ? { error_code: step.errorCode } : {}),
    ...(step.retries === undefined ? {} : { retries: step.retries }),
    ...(step.bytesTotal === undefined ? {} : { bytes_total: step.bytesTotal }),
  };
}

/** The relayed stream of a run, or a fresh unplanned one when the index is off. */
export function streamOf(run: { stream: RunStream } | undefined): RunStream {
  return run?.stream ?? new RunStream();
}

/** A run's own plan and data policy win over the overlay's. */
function withOverlay(
  run: RunBegin,
  hints: ReturnType<NonNullable<RunIndexOptions['overlayFor']>>
): RunBegin {
  const planned = run.planned ?? hints?.planned;
  const dataPolicy = run.dataPolicy ?? hints?.dataPolicy;
  return {
    ...run,
    ...(planned ? { planned } : {}),
    ...(dataPolicy ? { dataPolicy } : {}),
  };
}

export function createRunIndex(options: RunIndexOptions): RunIndex {
  const shipper = new Shipper(options);
  const now = options.now ?? Date.now;
  const clock: RunClock = {
    now,
    interval: options.progressIntervalMs ?? PROGRESS_INTERVAL_MS,
    heartbeat: options.heartbeatMs ?? RUN_HEARTBEAT_MS,
    follow: options.followIntervalMs ?? FOLLOW_INTERVAL_MS,
    maxFollow: options.maxFollowMs ?? MAX_FOLLOW_MS,
  };
  const detached = new Map<string, Run>();
  // The streams of runs a terminal poll just ended, so the poll after (or the same one) keeps stamping from them.
  const endedStreams = new Map<string, RunStream>();

  const registry = {
    remember(jobId: string, run: Run): void {
      if (detached.size >= MAX_DETACHED) {
        const oldest = detached.entries().next().value;
        if (oldest !== undefined) {
          detached.delete(oldest[0]);
          // An evicted run is no longer followed or renewed; its lease lapses to `lost`.
          oldest[1].abandon();
        }
      }
      detached.set(jobId, run);
    },
    forget(jobId: string, run: Run): void {
      if (detached.get(jobId) === run) detached.delete(jobId);
    },
  };

  return {
    begin(run) {
      const base: EventBase = {
        runId: run.runId ?? randomUUID(),
        pathKey: run.pathKey,
        startedAt: new Date(now()).toISOString(),
        ...(run.machine ? { machine: run.machine } : {}),
        ...(run.repo ? { repo: run.repo } : {}),
        ...(run.principal.tokenId ? { onBehalfOfTokenId: run.principal.tokenId } : {}),
      };
      const begun = withOverlay(run, options.overlayFor?.(run.pathKey));
      return new Run(shipper, base, begun, clock, registry);
    },
    jobEvents(jobId, events) {
      const run = detached.get(jobId);
      if (!run) return;
      for (const event of events) {
        if (event.type === 'step_done') run.stepDone(event);
        else run.observe(event);
      }
    },
    stampPolled(jobId, entries) {
      const stream = detached.get(jobId)?.stream ?? endedStreams.get(jobId) ?? new RunStream();
      return stream.polled(entries);
    },
    async endJob(jobId, outcome) {
      const run = detached.get(jobId);
      if (!run) return;
      detached.delete(jobId);
      endedStreams.delete(jobId);
      endedStreams.set(jobId, run.stream);
      if (endedStreams.size > MAX_DETACHED) {
        const oldest = endedStreams.keys().next();
        if (!oldest.done) endedStreams.delete(oldest.value);
      }
      await run.endFromPoll(outcome);
    },
  };
}
