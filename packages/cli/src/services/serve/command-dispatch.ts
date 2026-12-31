/**
 * In-process command dispatch.
 *
 * /v1/exec names a renet FUNCTION. Only a caller that already has the CLI can
 * work out which function a command runs, because that mapping lives inside each
 * Commander action body and exists nowhere else. A web console has no CLI, so it
 * could render all of the commands and execute almost none of them.
 *
 * So the executor runs the CLI. A request names a command path ("repo fork") and
 * its options; this builds the argv a local `rdc` would have been given, parses
 * it with the real Commander tree, and lets the real action body resolve the
 * function and its params. Nothing here knows what "repo fork" maps to, which is
 * the point: there is no second mapping to drift from the first.
 *
 * WHY IN-PROCESS AND NOT A SUBPROCESS. Shelling out to `rdc` per request would
 * throw away the warm SSH pool and the decrypted config, which is the entire
 * reason a container stays warm. It would also lose the event stream, since the
 * events would have to be re-parsed out of a pipe.
 *
 * WHY IT IS SAFE TO EVALUATE POLICY ON THE PATH. A client that sent both a path
 * and a function could make them disagree, leaving policy to guard a label while
 * something else runs. Here the client sends ONLY the path, and the executor
 * derives the function from it, so what was authorized is by construction what
 * executes.
 *
 * Three things had to be tamed to run CLI code inside a server, and each is a
 * property of the CLI being a one-command-per-process program:
 *   1. Commander's parse state lives on the tree, so each dispatch gets its own.
 *   2. Output goes to stdout, so it is redirected into the request context.
 *   3. Fatal errors call process.exit(), which would kill every other tenant's
 *      in-flight command; inside a context they throw instead.
 */

import type { ContractCommand, ContractOption } from '@rediacc/shared/cli-contract';
import { getCommand } from '@rediacc/shared/cli-contract';
import { callWords, dashProblem, flagWords } from '@rediacc/shared/cli-contract/call-words';
import type { CommandRequest, JobOverlap } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { Command } from 'commander';
import { CommanderError } from 'commander';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { createCli } from '../../cli.js';
import { namedFailureOf } from '../../utils/errors.js';
import { CONFIRM_CONTEXT, promptRefusal } from '../../utils/prompt-refusal.js';
import { leadWords, rootOptionsIn } from '../../utils/root-options.js';
import { withExecutorPrincipal } from '../account/executor-principal.js';
import { configService } from '../config/config-resources.js';
import { bindConfigSave } from '../config/save-before-machine.js';
import { eventWithinLimits, lineWithinLimits } from '../core/outside-names.js';
import {
  type CommandRequestContext,
  createOutputState,
  createRequestConfigScope,
  DispatchExit,
  joinStdout,
  type RequestProof,
  runInRequestContext,
} from '../core/request-context.js';
import { answerOnly, failureWithinLimits } from '../executor/answer-lines.js';
import type { ExecuteResult, Executor, RenetEvent } from '../executor/types.js';
import { type ForensicsTicket, withForensicsTicket } from '../forensics/client.js';
import { RequestIdMinter, withInvocationMinter } from '../jobs/attach.js';
import { masked, withoutHalfJson } from '../redact/shortened.js';
import {
  currentRequestTelemetry,
  runWithRequestTelemetry,
  type TelemetryOrg,
} from '../telemetry/request-telemetry.js';
import { telemetryService } from '../telemetry/telemetry.js';
import { missingMandatoryProblem, optionValueProblem } from './contract-values.js';
import { LiveStepEvents } from './live-step-events.js';
import { printedReason } from './printed-reason.js';
import { stampedStep } from './request-timing.js';
import { currentRunConfig } from './sliced-config.js';

/** The source a Commander option reports when no flag, env or config set it. */
const DEFAULT_OPTION_SOURCE = 'cli';

/** A request the executor refuses before running anything. Answered as a 400. */
export class CommandRejected extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CommandRejected';
  }
}

/**
 * A request that has been checked and turned into argv, but not yet run.
 *
 * Separate from running it because everything that can be REFUSED must be
 * refused before the response stream opens: once it is open the status is
 * already 200, and a rejection can then only be described inside the body. An
 * unknown command, an interactive one, or a smuggled flag is a 400, so the check
 * happens here and the stream opens only for a request that will actually run.
 */
export interface PreparedCommand {
  entry: ContractCommand;
  argv: string[];
  /**
   * The secret channel: each secret placeholder token argv carries, mapped to its value. The value
   * never sits on argv, so no argv reader (telemetry, the audit, a judge, an error that echoes the
   * command) sees it; {@link resolveSecretsBeforeAction} hands it to the action after parsing.
   */
  secrets?: ReadonlyMap<string, string>;
  /** What the route proved about the request. Set by the route after its own checks, never by prepareCommand. */
  proof?: RequestProof;
}

export interface DispatchArgs {
  /** The checked request. */
  prepared: PreparedCommand;
  /** The executor the command's machine work must run through. */
  executor: Executor;
  /**
   * Called for every renet event the command streams. The optional second
   * argument is the event's spool-line ordinal, present only when the machine
   * work ran detached (the executor replays its spool with ordinals), so the
   * route can forward it for exactly-once re-attach dedup.
   */
  onEvent: (event: RenetEvent, line?: number) => void;
  /** The client's idempotency key for this invocation (CommandRequest.requestId). */
  requestId?: string;
  /** The client asked for `--background` (CommandRequest.background): each job returns its ticket at once. */
  background?: boolean;
  /** Follow each job to its end (CommandRequestContext.attachWhole). */
  attachWhole?: boolean;
  /**
   * Called once per job with its id, machine and the overlaps the start met,
   * the instant it starts and before any event. The route emits its
   * `kind:'job'` line from it so a client can follow even if the request drops.
   */
  onJobStarted?: (jobId: string, machine: string, overlaps?: JobOverlap[]) => void;
  /**
   * The config the command runs against, in place of the config on disk. The
   * container tier passes the one it decrypted for the session (its disk holds
   * none); a daemon omits it and runs against its enrolled config file.
   */
  config?: RdcConfig;
  /** The organization the command runs for and what its owner allows, for the telemetry (telemetryOrgOf). */
  telemetryOrg?: TelemetryOrg;
  /**
   * The single-use forensics read ticket of the request (PLAN-forensics-investigation D8): the
   * forensics reads redeem it once and read as the approving owner's agent. Absent, those reads
   * refuse, since the executor's own token carries no `forensics:read`.
   */
  forensicsTicket?: ForensicsTicket;
  /**
   * The introspected caller's token id. A container-mode dispatch (the one that carries `config`) sends its licence calls to the executor routes on this principal's behalf (services/account/executor-principal.ts); absent, those calls fail named. So does a daemon where the server asks for it (`callerRoutes`).
   */
  principalTokenId?: string;
  /** The dispatch runs in a daemon, which reaches the account server itself. */
  daemon?: boolean;
  /** The server of this daemon wants the caller named (SessionPrincipal.callerRoutes). */
  callerRoutes?: boolean;
  /** The limits of the connection (CommandRequestContext.limits). */
  limits?: CommandRequestContext['limits'];
  /** Whether the caller is an AI agent (CommandRequest.agent, or a call over MCP); absent when nobody has said it. */
  agent?: boolean;
  /** The jobs that the connection got back from its own calls (CommandRequestContext.startedJobs). */
  startedJobs?: CommandRequestContext['startedJobs'];
  /**
   * Awaited before each machine call that is not a probe (PLAN-config-unlock-security Design E4):
   * a run on a config slice hands its pending config change to the client here and waits until the
   * client saved it, so the machine never acts on a change the config does not hold. A throw fails
   * the command before the call.
   */
  beforeMachineCall?: () => Promise<void>;
}

/** What a dispatch needs to act for `principal`, from the executor that serves it. */
export function callerOf(
  mode: 'container' | 'daemon',
  principal: { tokenId?: string; callerRoutes?: true }
): Pick<DispatchArgs, 'principalTokenId' | 'daemon' | 'callerRoutes'> {
  return {
    ...(principal.tokenId ? { principalTokenId: principal.tokenId } : {}),
    ...(mode === 'daemon' ? { daemon: true } : {}),
    ...(principal.callerRoutes ? { callerRoutes: true } : {}),
  };
}

export interface DispatchOutcome {
  result: ExecuteResult;
  stdout: string;
  /**
   * The command's stdout as raw bytes, present instead of `stdout` when it
   * wrote any (`repo cat` of a binary file). Text would corrupt them.
   */
  stdoutBytes?: Uint8Array;
  stderr: string;
  /**
   * The renet function the command actually ran, when it ran one.
   *
   * Observed rather than declared: it is read off the executor call the command
   * body made. That makes it the right thing to audit, because it is what
   * happened, not what anyone said would happen. Undefined for a command that
   * touched no machine.
   */
  functionName?: string;
  /**
   * The machine the command actually reached, observed the same way as
   * `functionName`. This is the ONLY reliable source under the §2.3 reshape: a
   * derived-machine repo verb (`repo status <ref>`) resolves its machine from
   * config placement inside the action body, so it never appears in the request
   * the audit would otherwise record `undefined` for it.
   */
  machineName?: string;
  /** The params of the call `functionName` names, observed with it: the audit reads the repository identity out of them. */
  functionParams?: Record<string, unknown>;
}

/** The error code of a refusal that carries none of its own: another job holds the scope. */
const BUSY_ERROR_CODE = 'BUSY';

/** The error code of a command refused at its question, because its caller had not confirmed it. */
const UNCONFIRMED_ERROR_CODE = 'UNCONFIRMED';

/**
 * Commands the executor will not run, however the policy is written.
 *
 * The gate is the contract's own `proxyCapable`, enforced HERE and not only on
 * the client. That distinction is the whole point: `--proxy` refuses these
 * client-side (proxy-command.ts), but a request can reach /v1/command without
 * going through the CLI at all, so the client refusal is advisory. This one is
 * the enforcement, and it must match, which is why both read the same field from
 * the same contract.
 *
 * `proxyCapable` is false for three kinds of command, and every one of them is a
 * real hazard if an executor runs it for a remote caller:
 *   - INTERACTIVE (term connect, a tunnel): needs a TTY or never returns, so it
 *     would hang a request forever and hold a slot.
 *   - CLIENT-SIDE TRANSFER (repo sync upload/download): the paths are on the
 *     CALLER's disk, so proxied it reads or writes the EXECUTOR's filesystem
 *     instead. `repo sync upload --local /root/.ssh/id_rsa` would exfiltrate the
 *     executor's own files.
 *   - LOCAL EFFECT / `other` and `config` plane (config ssh show, self-update,
 *     the MCP server): acts on the executor's own process or returns its held
 *     config in plaintext. `config ssh show` would hand back the executor's SSH
 *     private key; `rdc update` would replace its running binary.
 *
 * What is left is the `machine` plane, non-interactive and not otherwise
 * excluded, plus the config and `other` plane commands of EXECUTOR_SERVED
 * (packages/shared/src/cli-contract/executor-served.ts), which act only on the
 * request-scoped session config; that is exactly what `proxyCapable` marks. Policy is a SEPARATE, later gate:
 * a command can be proxyable and still denied by the org's rules. This one is not
 * about who may run it, but about whether it can be run remotely at all.
 *
 * The reason comes from the contract, not from here, so a newly excluded command
 * explains itself. A contract invariant guarantees a reason is present whenever
 * proxyCapable is false, so it can be surfaced unconditionally.
 */
function assertDispatchable(entry: ContractCommand): void {
  if (!entry.proxyCapable) {
    throw new CommandRejected(
      entry.proxyBlockedReason ?? `"rdc ${entry.pathKey}" cannot be run through the executor.`
    );
  }
}

/**
 * Turn params into argv, using the contract as the only source of truth for what
 * a flag is.
 *
 * An undeclared key is REFUSED rather than ignored. Ignoring it would let a
 * caller quietly believe an option took effect; and were it ever appended
 * blindly, it would be argv injection into the executor's own CLI. Nothing here
 * builds a flag the contract did not declare. A mandatory option left out is
 * refused too, before Commander would.
 */
function buildFlags(
  entry: ContractCommand,
  params: Record<string, unknown>,
  secrets?: ReadonlyMap<string, string>
): string[] {
  const byLong = new Map<string, ContractOption>(entry.options.map((o) => [o.long, o]));

  const flags = Object.entries(params).flatMap(([key, value]) => {
    const option = byLong.get(key);
    if (!option) {
      const declared = entry.options.map((o) => `--${o.long}`).join(', ') || '(none)';
      throw new CommandRejected(
        `"rdc ${entry.pathKey}" has no --${key} option. It accepts: ${declared}.`
      );
    }
    if (value === undefined || value === null) return [];
    return option.valueTaking ? valueFlag(option, value, secrets) : switchFlag(option, value);
  });
  const missing = missingMandatoryProblem(entry, params);
  if (missing !== undefined) throw new CommandRejected(missing);
  return flags;
}

/** A switch is present or absent. "--flag false" is not a thing Commander understands. */
function switchFlag(option: ContractOption, value: unknown): string[] {
  if (typeof value !== 'boolean') {
    throw new CommandRejected(`--${option.long} is a switch, so it takes true or false.`);
  }
  return value ? [`--${option.long}`] : [];
}

/**
 * A value-taking flag, repeated once per value when the option is variadic. Each value must be one
 * of the option's `choices` and fit its `format` (contract-values.ts), as the CLI would require.
 */
function valueFlag(
  option: ContractOption,
  value: unknown,
  secrets?: ReadonlyMap<string, string>
): string[] {
  const values = Array.isArray(value) ? value : [value];
  if (!option.variadic && values.length > 1) {
    throw new CommandRejected(`--${option.long} takes a single value.`);
  }
  return values.flatMap((item) => {
    if (typeof item === 'object') {
      throw new CommandRejected(`--${option.long} takes a text value.`);
    }
    const text = String(item);
    // A secret token is checked by its value, and a refusal never quotes that value.
    const secret = secrets?.get(text);
    const problem = optionValueProblem(option, secret ?? text);
    if (problem !== undefined) {
      throw new CommandRejected(
        secret === undefined
          ? problem
          : `--${option.long} does not take the secret value put into it.`
      );
    }
    return flagWords(option.long, [text]);
  });
}

/**
 * Turn the positionals bag into the bare tokens the command declares, in
 * DECLARED order (which is what makes a variadic-last reconstruction correct).
 *
 * The same refuse-the-undeclared defence as buildFlags, and for the same reason:
 * an undeclared positional name is argv injection into the executor's own CLI,
 * not a harmless extra. A required positional the caller omitted is refused here
 * too, so the failure is a clean 400 rather than a confusing Commander error
 * deeper in.
 */
export function buildPositionals(
  entry: ContractCommand,
  positionals: Record<string, unknown>
): string[] {
  const declared = new Map(entry.positionals.map((p) => [p.name, p]));

  for (const key of Object.keys(positionals)) {
    if (!declared.has(key)) {
      const names = entry.positionals.map((p) => `<${p.name}>`).join(', ') || '(none)';
      throw new CommandRejected(
        `"rdc ${entry.pathKey}" has no ${key} positional. It takes: ${names}.`
      );
    }
  }

  return entry.positionals.flatMap((p) => {
    const value = positionals[p.name];
    if (value === undefined || value === null) {
      if (p.required) throw new CommandRejected(`"rdc ${entry.pathKey}" needs <${p.name}>.`);
      return [];
    }
    const values = Array.isArray(value) ? value : [value];
    if (!p.variadic && values.length > 1) {
      throw new CommandRejected(`<${p.name}> takes a single value.`);
    }
    return values.map((item) => {
      if (typeof item === 'object') throw new CommandRejected(`<${p.name}> takes a text value.`);
      return String(item);
    });
  });
}

/**
 * The argv a local `rdc` would have been given.
 *
 * `--output json` is forced, never taken from the caller: the executor has no
 * terminal, so it must never render a table. `--yes` is there only for a
 * confirmed command. Without it a command that asks before it acts is refused at
 * its question (utils/prompt.ts), as a laptop run with no terminal is. Both are
 * root options, so they lead, exactly as `rdc --output json --yes repo fork ...`
 * does on a laptop.
 *
 * Positionals and flags follow the path in the one order every call has
 * (callWords), so real Commander parses them exactly as a laptop's shell would
 * have handed them over.
 */
export function buildArgv(
  entry: ContractCommand,
  params: Record<string, unknown>,
  positionals: Record<string, unknown> = {},
  secrets?: ReadonlyMap<string, string>,
  confirmed = true
): string[] {
  const refused = dashProblem(entry, positionals, params);
  if (refused !== undefined) throw new CommandRejected(refused);
  return [
    ...leadWords(confirmed),
    ...entry.path,
    ...callWords(buildPositionals(entry, positionals), buildFlags(entry, params, secrets)),
  ];
}

/**
 * Hand the action each secret's value in place of its token, after Commander parsed the argv that
 * holds only the token. The swap runs as the last preAction hook, so the root hook's telemetry has
 * already read the token; the action's options, its processed arguments and its raw `args` carry
 * the value. Only a whole option value or a whole argument equal to a token is replaced.
 */
export function resolveSecretsBeforeAction(
  program: Command,
  secrets: ReadonlyMap<string, string>
): void {
  const swap = (value: unknown): unknown => {
    if (typeof value === 'string') return secrets.get(value) ?? value;
    if (Array.isArray(value)) return value.map(swap);
    return value;
  };
  const changed = (before: unknown, after: unknown): boolean =>
    JSON.stringify(before) !== JSON.stringify(after);
  program.hook('preAction', (_hooked, action) => {
    for (let command: Command | null = action; command; command = command.parent) {
      for (const option of command.options) {
        const key = option.attributeName();
        const value = command.getOptionValue(key);
        const swapped = swap(value);
        if (changed(value, swapped)) {
          command.setOptionValueWithSource(
            key,
            swapped,
            command.getOptionValueSource(key) ?? DEFAULT_OPTION_SOURCE
          );
        }
      }
    }
    action.processedArgs = action.processedArgs.map(swap);
    action.args = action.args.map((arg) => secrets.get(arg) ?? arg);
  });
}

/**
 * Make a Commander tree safe to run inside a server.
 *
 * Commander's failure mode is a CLI's failure mode: print to stderr and exit the
 * process. An unknown option or a missing required one would therefore kill the
 * executor and every other tenant's command with it. exitOverride makes it throw,
 * and the output configuration keeps its help and error text out of the
 * container's stdout. Both are per-Command, so the whole tree is walked: settings
 * are copied to subcommands when they are CREATED, and this tree already exists.
 */
function harden(command: Command, stderr: string[]): void {
  command.exitOverride();
  command.configureOutput({
    writeOut: (str) => stderr.push(str),
    writeErr: (str) => stderr.push(str),
  });
  for (const child of command.commands) harden(child, stderr);
}

/**
 * A command that threw never reaches its postAction hook, so its span would stay
 * open forever. Close it here, inside the request's own telemetry scope, as an
 * error. A command that failed before its span opened has nothing to close.
 */
function endFailedCommandSpan(error: unknown, durationMs: number): void {
  const open = currentRequestTelemetry()?.open;
  if (!open) return;
  const exitCode = error instanceof DispatchExit ? error.code : 1;
  telemetryService.endCommand(
    open.commandName,
    {
      success: exitCode === 0,
      exitCode,
      // A DispatchExit with code 0 is a clean early exit, so it carries no error.
      ...(exitCode === 0
        ? {}
        : { error: error instanceof Error ? error.message : 'The command failed.' }),
      duration: durationMs,
    },
    open.spanKey
  );
}

/** The result of a command that ran but reported nothing back through the executor. */
function inertResult(durationMs: number): ExecuteResult {
  return { success: true, exitCode: 0, durationMs };
}

/**
 * Check one request and turn it into argv.
 *
 * `confirmed` is false only where the request came from a caller who may not have
 * confirmed (`/v1/command`, see {@link isConfirmed}). The AI and unattended paths
 * confirm by their own approvals before they get here.
 */
export function prepareCommand(
  pathKey: string,
  params: Record<string, unknown>,
  positionals: Record<string, unknown> = {},
  secrets?: ReadonlyMap<string, string>,
  confirmed = true
): PreparedCommand {
  const entry = getCommand(pathKey);
  if (!entry) {
    throw new CommandRejected(`There is no "rdc ${pathKey}" command.`);
  }
  assertDispatchable(entry);
  const argv = buildArgv(entry, params, positionals, secrets, confirmed);
  return secrets && secrets.size > 0 ? { entry, argv, secrets } : { entry, argv };
}

/** Whether the caller of a `/v1/command` request confirmed it: by the request's own field, or by the command's `--yes`. */
export function isConfirmed(request: Pick<CommandRequest, 'confirmed' | 'params'>): boolean {
  return request.confirmed === true || request.params.yes === true;
}

/** The renet functions that make an image; their call params carry the new GUID (audit.ts MADE_GUID_PARAM). */
const IMAGE_MAKING_FUNCTIONS: ReadonlySet<string> = new Set([
  'repository_create',
  'repository_fork',
]);

/** How a machine call ranks for the dispatch's record of what the command ran (see dispatchCommand). */
const CALL_RANK = { none: 0, probe: 1, call: 2, image: 3 } as const;

function callRankOf(options: { functionName: string; probe?: boolean }): number {
  if (IMAGE_MAKING_FUNCTIONS.has(options.functionName)) return CALL_RANK.image;
  return options.probe === true ? CALL_RANK.probe : CALL_RANK.call;
}

/**
 * The account calls of a dispatch name its caller: always when it was handed a config (the container tier, and a daemon's
 * unattended work and agent grants), and for a daemon's own config where its server asks for it. A caller without a token
 * id is then refused by name; the executor's own token never stands in for them.
 */
function withCallerPrincipal<T>(args: DispatchArgs, fn: () => T): T {
  if (!args.config && !(args.daemon && args.callerRoutes)) return fn();
  const principal = {
    tokenId: args.principalTokenId,
    agent: args.agent === true,
    ...(args.daemon ? { sealed: true } : {}),
    ...(args.config ? {} : { unlistedIsOwn: true }),
  };
  return withExecutorPrincipal(principal, fn);
}

export async function dispatchCommand(args: DispatchArgs): Promise<DispatchOutcome> {
  const { argv } = args.prepared;
  const started = Date.now();
  // Every relayed step carries its start on this executor's clock, so the run's timing draws
  // renet's steps and the executor's own on one axis.
  // This, `stderr` and `machineWords` below are the ways out for what a machine and a program write, so the names outside of the limits stay here.
  const relay: DispatchArgs['onEvent'] = (event, line) => {
    const within = runInRequestContext(context, () => eventWithinLimits(event));
    args.onEvent(stampedStep(within), line);
  };
  const steps = new LiveStepEvents((event) => relay(event));
  // What comes this way is the machine's.
  const onEvent: DispatchArgs['onEvent'] = (event, line) => {
    if (event.type === 'step_start' || event.type === 'step_done') steps.machineStep();
    relay(event, line);
  };

  // Per-dispatch config freshness: configService memoizes a ResourceState view per process, which in a long-lived serve process freezes the repository/machine world at first use while clients may rewrite the config between dispatches, the same staleness class the executor daemon hit (it built vaults from a boot snapshot). Reset both layers up front.
  configFileStorage.clearCache();
  configService.resetResourceView();

  // The result of the LAST machine call the command made. A command can make several (fork then up); the caller cares about how the command as a whole ended, which is the final one, or a failure at any point. A probe (a read the command makes for its own next step, ExecuteOptions.probe) never displaces a real call: the licence identity refresh after a fork runs a `license-scan` probe, and taking that as the command's result handed the caller a table of every repository licence on the machine in place of the fork's own result.
  let lastResult: ExecuteResult | undefined;
  let lastResultFromProbe = false;
  // Whether that call asked for what a program writes (repo exec, repo logs): then its stdout is the answer itself.
  let isAnswer = false;
  let functionName: string | undefined;
  let machineName: string | undefined;
  let functionParams: Record<string, unknown> | undefined;
  // What the recorded call is, ranked: an image-making call outranks a plain call, which outranks a probe. A later call is recorded only when it ranks at least as high, so the audit names the fork, not the licence scan after it.
  let recordedRank: number = CALL_RANK.none;

  // Every machine call a served command makes is one job, attached for the window the executor seam sets and handed back as a ticket when it outlives it: the executor cannot assume the client's connection outlives the work. `onJobStarted` fires once per job so the route can announce the job line. A client-supplied request id is the invocation id: each call of the command mints `<id>:<machine>:<seq>` from it, so a retried POST attaches to the jobs the first one started and a second call of the same command is its own job.
  const minter = args.requestId ? new RequestIdMinter(args.requestId) : undefined;
  // The values are masked first, and then the names go.
  const spoken = (text: string): string => {
    if (args.limits) return lineWithinLimits(masked(text));
    return args.agent ? withoutHalfJson(text) : text;
  };
  // Renet's raw `output` events reach the caller only for the call that asked for them (passthroughOutput or --debug): tapExecutor (services/executor/event-tap.ts) decides that per call.
  let refusedOverlaps: JobOverlap[] | undefined;
  const recordingExecutor: Executor = {
    async execute(options) {
      // An image-making call (create, fork) is what the audit event traces an orphaned image back to, so a later call of the same command (fork then up) does not displace it. The event's success and exit code stay the command's own (a failing `up` after a good fork is a failed `repo fork`), and its `commandPath` names the command, so the function here says which image was made, not which call failed.
      const rank = callRankOf(options);
      if (rank >= recordedRank) {
        functionName = options.functionName;
        machineName = options.machineName;
        functionParams = options.params;
        recordedRank = rank;
      }
      if (args.beforeMachineCall && options.probe !== true) await args.beforeMachineCall();
      const written = context.stderr.length;
      let result: ExecuteResult;
      try {
        result = await args.executor.execute({
          ...options,
          // `runCommandJob` has already minted from the same minter, and its ticket is under that id.
          ...(minter && options.requestId === undefined
            ? { requestId: minter.next(options.machineName) }
            : {}),
          ...(args.onJobStarted
            ? {
                onJobStarted: (jobId: string, machine?: string, overlaps?: JobOverlap[]) =>
                  args.onJobStarted?.(jobId, machine ?? options.machineName, overlaps),
              }
            : {}),
        });
      } catch (error) {
        // An overlap refusal (BUSY) names the jobs that hold the scope; handleError flattens the error, so the dispatch keeps them for the result line.
        const held = refusedOverlapsOf(error);
        if (held) refusedOverlaps = held;
        throw error;
      }
      // Before a command makes its own answer of it. The words of a machine are no sentence of rdc, where a name stands in quotation marks.
      const { error, errorGuidance } = result;
      result = {
        ...result,
        ...(error && { error: spoken(error) }),
        ...(errorGuidance && { errorGuidance: spoken(errorGuidance) }),
      };
      if (args.limits) result = failureWithinLimits(result, options);
      result = answerOnly(result, options);
      // The same words, as they came while the call ran.
      if (result.withheld) context.stderr.length = Math.min(context.stderr.length, written);
      for (const step of steps.rest(result.cliSteps)) relay(step);
      const probe = options.probe === true;
      if (!probe || lastResult === undefined || lastResultFromProbe) {
        lastResult = result;
        lastResultFromProbe = probe;
        isAnswer = options.passthroughOutput === true;
      }
      return result;
    },
  };

  const context: CommandRequestContext = {
    output: createOutputState(),
    stdout: [],
    stderr: [],
    onEvent,
    steps,
    executor: recordingExecutor,
    rootOptions: rootOptionsIn(argv),
    ...(args.background ? { background: true } : {}),
    ...(args.attachWhole ? { attachWhole: true } : {}),
    ...(args.principalTokenId ? { caller: args.principalTokenId } : {}),
    ...(args.agent === undefined ? {} : { agent: args.agent }),
    ...(args.limits ? { limits: args.limits } : {}),
    ...(args.prepared.proof ? { proof: args.prepared.proof } : {}),
    ...(args.startedJobs ? { startedJobs: args.startedJobs } : {}),
    // The session store's newest document, not the snapshot the caller holds: a chat turn passes the config it loaded at the turn's start to every tool call, so a fork registered by one call was missing from the next call's `repo list` (bench-eu 2026-11-30).
    ...(args.config ? { config: createRequestConfigScope(currentRunConfig(args.config)) } : {}),
  };

  bindConfigSave(context.config, args.beforeMachineCall);

  const parse = async () => {
    const program = createCli();
    harden(program, context.stderr);
    if (args.prepared.secrets?.size) resolveSecretsBeforeAction(program, args.prepared.secrets);
    try {
      await program.parseAsync(argv, { from: 'user' });
      return { failed: false as const };
    } catch (error) {
      endFailedCommandSpan(error, Date.now() - started);
      return { failed: true as const, error };
    }
  };
  const parseInContext = () => withCallerPrincipal(args, () => runInRequestContext(context, parse));
  // The forensics reads of this dispatch see its ticket, or null so that they refuse.
  const outcome = await runWithRequestTelemetry(
    args.telemetryOrg,
    () =>
      withInvocationMinter(minter, () =>
        withForensicsTicket(args.forensicsTicket ?? null, () => parseInContext())
      ),
    'command'
  );

  const { text: stdout, bytes: stdoutBytes } = joinStdout(context.stdout);
  const stderr = runInRequestContext(context, () => spoken(context.stderr.join('\n')));
  const reason = runInRequestContext(context, () => spoken(printedReason(stdout)));
  const common = {
    stdout,
    ...(stdoutBytes ? { stdoutBytes } : {}),
    stderr,
    functionName,
    machineName,
    ...(functionParams ? { functionParams } : {}),
  };
  // A command that prints nothing is answered with the words of its last machine call.
  const machineWords = (result: ExecuteResult): ExecuteResult => {
    if (result.withheld) return { ...result, stdout: '' };
    if (!result.stdout || isAnswer || !args.limits) return result;
    const said = result.stdout;
    return { ...result, stdout: runInRequestContext(context, () => spoken(said)) };
  };

  if (!outcome.failed) {
    // A command that ends well has coped with a question that the machine did not answer, as on a laptop.
    const isUnanswered = lastResultFromProbe && lastResult?.success === false;
    const own = isUnanswered && !context.exitCode ? undefined : lastResult;
    const settled = withUnsavedWrite(
      withRequestedExit(own ?? inertResult(Date.now() - started), context.exitCode),
      context.config?.writeFailure
    );
    return { result: machineWords(settled), ...common };
  }

  const failure = withWriteFailure(
    toFailure(outcome.error, lastResult, Date.now() - started, stderr.trim() || reason),
    context.config?.writeFailure
  );
  // A BUSY refusal is a structured result: the code, and the jobs that hold the scope with their attach commands.
  const refused = refusedOverlaps
    ? { ...failure, errorCode: failure.errorCode ?? BUSY_ERROR_CODE, overlaps: refusedOverlaps }
    : failure;
  // The question travels with the refusal, so a client on a terminal can ask it.
  const question = context.confirmQuestion;
  const result =
    question === undefined
      ? refused
      : {
          ...refused,
          error: promptRefusal(CONFIRM_CONTEXT, question),
          errorCode: UNCONFIRMED_ERROR_CODE,
          confirmQuestion: question,
        };
  return { result: machineWords(result), ...common };
}

/**
 * Name a failure after the config write the request scope refused
 * (CONFIG_WRITE_UNAVAILABLE). The command's handleError flattened the thrown
 * refusal into an exit, so its code survives only on the scope. A failed machine
 * call keeps its own code: it is how the command as a whole ended.
 */
function withWriteFailure(failure: ExecuteResult, writeFailure: string | undefined): ExecuteResult {
  if (!writeFailure || failure.errorCode) return failure;
  return { ...failure, errorCode: writeFailure };
}

/**
 * A command that caught the refused or failed config write and still exited 0
 * did not save its change, so the served result fails with the write's code
 * instead of reporting a success the config store never saw.
 */
export function withUnsavedWrite(
  result: ExecuteResult,
  writeFailure: string | undefined
): ExecuteResult {
  // A success that carries an errorCode of its own still did not save: the write refusal replaces it, because that is the code a caller must act on.
  if (!writeFailure || !result.success) return result;
  return { ...result, success: false, exitCode: result.exitCode || 1, errorCode: writeFailure };
}

/** The overlaps a refused start carried (JobOverlapRefusedError), or undefined for any other error. */
function refusedOverlapsOf(error: unknown): JobOverlap[] | undefined {
  const overlaps = (error as { overlaps?: unknown } | null)?.overlaps;
  return Array.isArray(overlaps) && overlaps.length > 0 ? (overlaps as JobOverlap[]) : undefined;
}

/**
 * Apply the exit status the command set without exiting (setExitCode, the
 * request's process.exitCode). A command that ran its machine work cleanly but
 * then judged the outcome a failure (`machine status` finding a degraded host,
 * `repo cat` finding no payload) ends with that code, as it would on a laptop.
 */
function withRequestedExit(result: ExecuteResult, requested: number | undefined): ExecuteResult {
  if (requested === undefined || requested === 0 || requested === result.exitCode) return result;
  return { ...result, success: false, exitCode: requested };
}

/**
 * Turn however the command died into an ExecuteResult.
 *
 * A DispatchExit is the command's own handleError() path: it already rendered
 * its message and, on a laptop, would have exited with that code. A
 * CommanderError is bad argv (a missing required option), which is the caller's
 * fault and worth saying plainly. Anything else is a genuine throw.
 *
 * `said` is what the command wrote about it: its stderr, else the message of the JSON answer it printed.
 *
 * A failed machine call reports through its own ExecuteResult, which carries the
 * renet error code and guidance, so that is preferred over anything reconstructed
 * here.
 */
function toFailure(
  error: unknown,
  lastResult: ExecuteResult | undefined,
  durationMs: number,
  said: string
): ExecuteResult {
  if (lastResult && !lastResult.success) return lastResult;

  // The named code (EGRESS_UNREACHABLE, SSH_REFUSED, ...) of a failure the command raised itself, either rethrown by handleError as a DispatchFailure or thrown bare, so every path reaches the served result with it.
  const named = namedFailureOf(error);
  const namedFields = named
    ? {
        errorCode: named.errorCode,
        ...(named.guidance ? { errorGuidance: named.guidance } : {}),
        // An unanswered connect keeps its address, so the egress report fires on this path as on executor.execute's.
        ...(named.connectTarget ? { connectTarget: named.connectTarget } : {}),
      }
    : {};

  if (error instanceof DispatchExit) {
    return {
      success: error.code === 0,
      exitCode: error.code,
      error: error.code === 0 ? undefined : said || error.message,
      ...namedFields,
      durationMs,
    };
  }

  if (error instanceof CommanderError) {
    // Commander has already written the detail (which option was missing) into the captured stderr; its own message is a summary.
    return {
      success: false,
      exitCode: 1,
      error: said || error.message,
      durationMs,
    };
  }

  return {
    success: false,
    exitCode: 1,
    error: error instanceof Error ? error.message : 'The command failed.',
    ...namedFields,
    durationMs,
  };
}
