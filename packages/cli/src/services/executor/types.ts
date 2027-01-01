/**
 * The executor seam.
 *
 * `Executor` is the narrow waist every machine-plane command funnels through.
 * LocalExecutorService (local-executor.ts) is the implementation: it opens SSH
 * to the machine and runs renet there.
 *
 * WHAT THIS SEAM IS NOT, because it was tried and it was wrong. There used to be
 * a second implementation here, a RemoteExecutor that shipped ExecuteOptions to
 * an `rdc serve` over HTTPS, and `--proxy` selected it. That could not work, and
 * the reason is worth keeping: this seam sits INSIDE each command's action body,
 * and a command does config work on its way here. `repo up` reads the repository
 * from the local config and allocates a network id before it ever calls
 * execute(). A proxy client holds no config at all, so it died long before
 * reaching the seam.
 *
 * So `--proxy` now intercepts one level up, at the COMMAND, and sends a contract
 * path plus params to the executor, which runs the real command itself
 * (services/serve/command-dispatch.ts). The client parses, prompts and renders;
 * the executor holds the config, the SSH keys and the master password. This
 * seam's remaining job is to be the single point every LOCAL execute() flows
 * through, which is what lets the event tap observe them all.
 *
 * The non-serializable field (`onEvent`) is realized on the wire as the NDJSON
 * event stream, so the client's render path is identical in both modes.
 */

import type { JobOverlap, JobState, WireEventType } from '@rediacc/shared/cli-contract/wire';
import type { BusyWith } from './busy.js';

/**
 * One step of a `job start --steps` plan, as renet keeps it in the spool. The
 * same shape as services/jobs/steps.ts SpoolStep, restated rather than imported:
 * this seam module must not reach the step registry (which reaches the
 * executor), or every config-only command importing the request context would
 * look machine-touching to the plane rule (packages/cli/scripts/lib/plane-rules.ts).
 */
interface JobStepPlan {
  name: string;
  on: 'success' | 'failure' | `marker:${string}`;
  params?: Record<string, string | number | boolean>;
  needs_output?: boolean;
}

/** Structured event from renet's NDJSON events protocol. */
export interface RenetEvent {
  /** Every wire event type, the run event contract's (PLAN-run-animations D3) included. */
  type: WireEventType;
  ts?: string;
  name?: string;
  msg?: string;
  level?: string;
  duration_ms?: number;
  detail?: string;
  data?: unknown;
  /** The step's start in epoch milliseconds on the executor's clock (serve/request-timing.ts). */
  started_at_ms?: number;
  /** Where the step spends its time; a renet step without one is the machine's. */
  place?: 'account' | 'routing' | 'executor' | 'network' | 'machine';
  /** `step_retry`: the attempt now starting (1-based), of how many, and why the last one failed (wire.ts). */
  attempt?: number;
  max_attempts?: number;
  reason?: string;
  /** `run_data`: one real value of the run, under its name. */
  key?: string;
  value?: string | number | boolean;
}

/**
 * A start precondition renet checks against the machine before any job or unit
 * exists (agent/plans/PLAN-detached-jobs.md section 14; private/renet/pkg/jobs
 * precondition.go). It replaces the client-side `repository_list` probe a
 * mutating verb used to run first.
 */
export type RepoExpectation =
  'repo_present' | 'repo_absent' | 'repo_unmounted' | 'ceph_datastores_exist';

/** A machine referenced by an operation besides the primary target (backup peers). */
export interface ExtraMachine {
  ip: string;
  port?: number;
  user: string;
  datastore?: string;
  /** The peer's own recorded host key lines, which a renet verb reaching it pins. */
  knownHosts?: string;
}

/** Options for executing a renet function against a machine or cluster. */
export interface ExecuteOptions {
  /** The name for messages, where `params.repository` is a GUID. */
  label?: string;
  /** Function name to execute */
  functionName: string;
  /** Target machine name (must exist in the executor's config) */
  machineName: string;
  /** The CLI command that asked for this call (`repo create`), named in the job ticket and in a refusal. Unset, the executor reads it from the output service, which inside the executor daemon names the daemon's own `executor-daemon run`, so the daemon client sets it before the call crosses the socket. */
  verb?: string;
  /**
   * Target a cluster instead of a machine. When set, execution routes to the
   * cluster's control node and KUBECONFIG is injected into the renet env (the
   * analog of DOCKER_HOST on a machine). Mutually exclusive with a machine
   * target.
   */
  kubeCluster?: string;
  /**
   * The resolved placement's datastore mount path, overriding the machine's
   * default datastore FOR THIS DISPATCH (#74).
   *
   * renet reads the datastore from the MACHINE VAULT (`p.Datastore()` ->
   * `machineDatastore`, set only by `WithMachineVault`), which the CLI builds from
   * the config machine record. A `datastore` PARAM is not a channel to it: the
   * kube_* verbs happen to read `p.Export("datastore")`, but `repository_create`
   * calls `AddDatastore`, which reads the vault. So a repo living on a NAMED
   * datastore had no way to say so, and every dispatch silently used the machine's
   * default docker datastore instead of the datastore the repo was created on.
   *
   * This is that channel. It does not change the default, a machine with no named
   * datastore still falls back exactly as before; it lets a caller that KNOWS the
   * placement stop staying silent about it.
   */
  datastore?: string;
  /**
   * The machine is not the place that the config has for the repository. The network ID in its record is left out then, and the one in
   * `params` goes along when the caller states it.
   */
  elsewhere?: boolean;
  /** Parameters to pass to the function */
  params?: Record<string, unknown>;
  /**
   * Run an allow-listed renet command kind (`job start --command <name> --args <json>`, section 14) instead of a vault
   * function: `setup`, `list-all`, `backup-unit`, `daemons-restart`, `backup-cancel`, `backup-status`, `backup-schedule`, `backup-journal`, `license-status`, `license-scan`, `license-write` and `infra-push`. `functionName`
   * then names the kind (the ticket and the lock class read it), `params` stays empty, and the job carries no vault.
   * `args` is JSON for the argv builder in renet, never a secret.
   */
  commandKind?: {
    name: string;
    args?: Record<string, unknown>;
    /**
     * A blob the kind reads from stdin (`backup-schedule`'s plan, which carries env files with credentials, and `license-write`'s signed blob). renet stages
     * it through the 0600 tmpfs file a vault uses, so it never reaches an argument, the status file or the ticket.
     */
    payload?: string;
  };
  /**
   * Extra machines for multi-machine operations (e.g. backup push to a peer).
   *
   * Normally OMITTED: the executor derives it from `params` against its own
   * config (resolveExtraMachines). Pass it explicitly only from tests or from
   * code that already holds resolved machines. A proxy client can never supply
   * this, because it holds no config.
   */
  extraMachines?: Record<string, ExtraMachine>;
  /** Timeout in milliseconds; unset, renet cancels at 10 minutes except for the functions that resolveRenetTimeoutMs names */
  timeout?: number;
  /** Enable debug output */
  debug?: boolean;
  /** Output as JSON */
  json?: boolean;
  /** Skip restarting the rediacc-router service after binary update */
  skipRouterRestart?: boolean;
  /**
   * Run the renet that the machine has, whatever the function, and never bring another one: for a question that must change
   * nothing. An older renet then answers that it does not know the function.
   */
  asIs?: boolean;
  /** Capture stdout/stderr instead of streaming them directly */
  captureOutput?: boolean;
  /**
   * A regular expression for the lines of stdout that are the answer, for a call that also prints others
   * (`backup cancel`). A request gets only those lines, in its result and in its events, `debug` included.
   */
  answerLines?: string;
  /**
   * Stream the REMOTE process's own stdout to the caller, live.
   *
   * Off by default and opted into per command, because the default handler
   * detects step events and drops every other line: right for `repo up`/`fork`/
   * `push`, where renet's chatter is noise, and wrong for the three verbs whose
   * output IS the answer (`repo exec`, `repo logs`, `run -f`), which printed
   * nothing at all until this existed.
   *
   * Not a synonym for `debug`: this strips renet's `[<function>] ` relay prefix
   * and its logrus lines, so only the inner process's bytes survive. Unlike
   * `captureOutput` it streams, which `repo logs --follow` depends on.
   */
  passthroughOutput?: boolean;
  /** Enable NDJSON events mode: renet emits structured events instead of text */
  eventsMode?: boolean;
  /**
   * Callback for handling NDJSON events in real time. Never crosses the wire.
   *
   * The optional second argument is the event's 1-based spool-line ordinal,
   * present only on a detached job's replayed stream, where it lets a
   * re-attaching client dedupe on resume. A synchronous stream omits it.
   */
  onEvent?: (event: RenetEvent, line?: number) => void;
  /** Suppress CLI step spinners (steps still recorded for the timeline) */
  quietSpinners?: boolean;
  /**
   * How long the call stays attached to the machine job it starts
   * (agent/plans/PLAN-detached-jobs.md section 15). Set by the ENTRY POINT at
   * the executor seam (executor-factory's attach decorator), never by a verb:
   * unset is unlimited (a direct terminal run), JOB_ATTACH_WINDOW_MS for the
   * proxy, the web console and MCP, 0 for `--background`. A job that finishes
   * inside the window returns its result; one that outlives it returns the
   * ticket (`state: 'running'`).
   *
   * Every renet call runs as a job (section 14) except the section 24
   * exemptions (`runsOutsideJob`), so there is no `detached` switch.
   */
  attachWindowMs?: number;
  /**
   * A probe whose answer the command needs before it goes on (a read whose
   * output decides the next call). `--background` does not shorten its window:
   * a probe that handed back a ticket would answer empty and the command would
   * fail open on it. The entry point's other windows still apply.
   */
  probe?: boolean;
  /**
   * The job's idempotency key (section 17). Normally unset: the executor mints
   * `<invocation>:<machine>:<seq>` once per call, and a start retried after a
   * dropped answer carries the same id, so renet attaches it to the first job.
   */
  requestId?: string;
  /**
   * The client-side step plan (`job start --steps`, section 18), written into
   * the job's spool so every observer finds the same plan. Set by
   * `executorJobCall` for a command that runs through `runJob`.
   */
  jobSteps?: JobStepPlan[];
  /**
   * The caller owns the call's ticket (`runJob` writes `starting`, `started`
   * and `finished` around the start), so the executor writes none of its own.
   */
  externalTicket?: boolean;
  /**
   * Called once with the job id the instant a job starts, before any event is
   * streamed. The serve route uses it to emit its `kind:'job'` line so a client
   * can follow even if the request drops before the first event. The machine
   * and the overlaps the start met ride along for that line.
   */
  onJobStarted?: (jobId: string, machine?: string, overlaps?: JobOverlap[]) => void;
  /**
   * The vault's root `expect` (section 14): renet refuses the start, with no
   * unit spawned, when the task repository's state on the machine fails it.
   * Normally unset by the verb: the executor seam stamps the expectation
   * `resolveRepoRef` recorded for this repository and machine (executor-factory
   * vault directives). A call that stays on `renet execute` (`runsOutsideJob`)
   * is checked by the client-side probe instead, because only `job start`
   * evaluates it.
   */
  expect?: RepoExpectation;
  /**
   * Ask renet to allocate the task repository's network ID inside `job start`
   * (`network_id: "auto"`, section 14) instead of the client probing
   * `network_used` and allocating. Applied only when the vault's repository
   * entry carries no ID; the IDs the config already holds go along as
   * `network_id_exclude`. The allocated ID comes back as
   * `ExecuteResult.networkId` and the seam records it in the config.
   */
  networkIdAuto?: boolean;
  /**
   * Skip the post-success repo-identity license refresh for create/fork.
   * Callers that defer must invoke refreshIdentityFor() themselves once the
   * repository is in its final state (e.g. compound fork --up flows).
   */
  deferIdentityRefresh?: boolean;
}

/** Result of an execution. Serializable: this is the proxy's response envelope. */
export interface ExecuteResult {
  /** What had the app, when the call failed on that. */
  busyWith?: BusyWith;
  /** The call ended in rdc before it went to the machine, so nothing was done there and the machine said nothing. */
  neverSent?: true;
  /** The words of the machine are not for whoever asks, and stand in no field that is shown. `stdout` is there for the command alone. */
  withheld?: true;
  /** Whether execution succeeded */
  success: boolean;
  /** Exit code from renet */
  exitCode: number;
  /** Error message if failed */
  error?: string;
  /** Stable machine-readable error code, when available */
  errorCode?: string;
  /** Actionable guidance for operators or automation */
  errorGuidance?: string;
  /** The question a served command was refused at, because its caller had not confirmed it. */
  confirmQuestion?: string;
  /**
   * The machine address an `EGRESS_UNREACHABLE` connect never got an answer from. Set only for that code; `rdc serve` sends it in the egress-unreachable report and removes it before the result line is written.
   */
  connectTarget?: { host: string; port: number };
  /** Structured repo-license reason from renet, when available */
  licenseFailureReason?: string;
  /** Total execution duration in milliseconds (includes SSH, provisioning, etc.) */
  durationMs: number;
  /** Renet operation duration in milliseconds (just the remote function execution) */
  operationDurationMs?: number;
  /** Captured stdout, when requested */
  stdout?: string;
  /** Captured stderr, when requested */
  stderr?: string;
  /**
   * True when the full renet output was already echoed to the terminal
   * (non-capture failure path), so failure renderers must not repeat it.
   */
  outputEchoed?: boolean;
  /** The machine job the call ran as. */
  jobId?: string;
  /** The job's request id (section 17), so a caller can find the ticket. */
  requestId?: string;
  /**
   * The job's state when the call returned. `running` means the job outlived
   * the attach window and this result is the ticket, not the answer; the work
   * goes on, and `rdc job wait <id>` follows it.
   */
  state?: JobState;
  /** When the job ended, by the machine's own clock. */
  finishedAt?: string;
  /** True when the job finished inside the attach window. */
  attached?: boolean;
  /** The network ID `job start` allocated for a `network_id: "auto"` vault (section 14). */
  networkId?: number;
  /** The live jobs and scheduled units the start met (section 19). J21 renders them. */
  overlaps?: JobOverlap[];
  /** Step timing from renet (parsed from JSON output) */
  steps?: { name: string; duration_ms: number; detail?: string }[];
  /** CLI-side step timing (config, SSH connect, provision, verify, license) */
  cliSteps?: { name: string; duration_ms: number; detail?: string; startedAtMs?: number }[];
  /** All steps combined (CLI overhead + renet execution) */
  allSteps?: { name: string; duration_ms: number; detail?: string }[];
}

/**
 * The seam. LocalExecutorService implements it.
 *
 * Resolve one with `getExecutor()` (executor-factory.ts) rather than importing
 * the implementation directly, so a dispatch can pin its own and the event tap
 * can observe every call.
 */
export interface Executor {
  execute(options: ExecuteOptions): Promise<ExecuteResult>;
}
