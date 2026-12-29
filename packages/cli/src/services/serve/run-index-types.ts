import { isWarningsOnlyRun } from '@rediacc/shared/cli-contract/run-outcome';
import {
  type RawRunStep,
  type RunData,
  type RunDataPolicy,
  type RunLeftBehind,
  type RunStep,
  type WireEvent,
} from '@rediacc/shared/cli-contract/wire';
import { type SessionPrincipal } from './sessions.js';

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
export type RunState = 'running' | 'detached' | 'succeeded' | 'warnings' | 'failed' | 'cancelled';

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

export interface RunBegin {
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

export interface RunOutcome {
  state: Exclude<RunState, 'running'>;
  exitCode?: number;
  errorCode?: string;
  /** What the command printed; the last 8 KiB of both are sealed into the result object's tail. */
  stdout?: string;
  stderr?: string;
  /** Why it failed, in the words of whoever stopped it; kept where the command itself printed nothing. */
  error?: string;
  /** The structured result when it differs from stdout; absent, stdout is the result. */
  result?: string;
}

export interface RunHandle {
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

export interface RunEvent {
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

/** The shipping side shared by every run: one delivery with retries, never throwing. */
