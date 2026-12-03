/**
 * AI tools (D9 and D10 of PLAN-console-ai-providers): the LM1 registry's
 * executor-served entries become AI SDK tools that run in process.
 *
 * Every call takes the executor's own path, in its order: `prepareCommand`
 * refuses an unknown, non-proxyable or smuggled-flag call; the target is
 * resolved from the session config the command will run against
 * (`resolveExecutorTarget`); and `authorize`, the executor's enforcement point
 * for `decide()` (PLAN-rmcp-decide.md D3), answers before anything is
 * dispatched. Nothing here judges a command itself.
 *
 * The principal is an agent, always, and this module is what makes it one: the
 * loop host hands over the verified session principal and, for a chat bound to
 * an agent grant, that grant's opt-ins. A tool's input is the registry's
 * schema, so a model cannot name a principal kind or an opt-in: a field the
 * schema does not declare is refused before anything else, including a
 * contract flag the registry leaves out (`--debug`, `--yes`), and
 * `prepareCommand` still refuses anything the contract does not declare. Without a grant the opt-ins are empty (`source: 'none'`), so
 * `decide()` refuses grand-repo and cluster mutations for the agent.
 *
 * A `needs_confirmation` answer, or a hold the chat's autonomy gate places on
 * an allowed call (autonomy.ts), runs nothing: the tool returns an
 * `approval_required` result carrying the exact command and its risk,
 * {@link stopOnApproval} ends the turn on it, and the loop issues the
 * single-use approval token (approvals.ts) in the `approval_required` event.
 * The only confirmation a call here claims is the grant an approved token left
 * for exactly its argv, consumed by that one call.
 *
 * Command output is untrusted (untrusted.ts): stripped and stored whole under a handle, and the
 * model reads a fenced compact view of it within a token budget (tool-results.ts).
 */

import { AI_TOOL_VIEWS } from '@rediacc/shared/ai/suggestion';
import { isPreviewRun } from '@rediacc/shared/auth';
import { CLI_CONTRACT, type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import { isWarningsOnlyRun } from '@rediacc/shared/cli-contract/run-outcome';
import type { AiApprovalCommand, AiApprovalRisk, AiEvent } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import type { DecisionNext, DecisionTarget } from '@rediacc/shared/policy';
import { jsonSchema, type StopCondition, type ToolSet, tool } from 'ai';
import { z } from 'zod';
import type { RenetEvent } from '../executor/types.js';
import type { TargetRef } from '../policy/target.js';
import {
  CommandRejected,
  type DispatchOutcome,
  type PreparedCommand,
  prepareCommand,
} from '../serve/command-dispatch.js';
import {
  type AgentGrantOverrides,
  authorize,
  clusterSubjectOf,
  PolicyDenied,
  resolveExecutorTarget,
} from '../serve/policy.js';
import type { SessionPrincipal } from '../serve/sessions.js';
import { riskOf, UNGRANTABLE_HOLDS } from './autonomy.js';
import { unknownRefProblem } from './config-refs.js';
import type { ResultScope } from './result-store.js';
import { modelOutputOf, shapeOutput } from './tool-results.js';

/** The tool input field that asks for `--background`; not a contract option. */
const BACKGROUND_FIELD = 'background';

/**
 * The registry's `machine status` views (commands/mcp/custom-tools.ts): each
 * runs the command with one fixed section switch. A drift test holds this table
 * to the views' own argv.
 */
export const VIEW_SWITCHES: Readonly<Record<string, Readonly<Record<string, true>>>> =
  Object.fromEntries(
    Object.entries(AI_TOOL_VIEWS)
      .filter(([, view]) => Object.keys(view.switches).length > 0)
      .map(([name, view]) => [name, view.switches])
  );

/** One prepared command handed to the loop host's runner. */
export interface AiToolRun {
  prepared: PreparedCommand;
  /** The model asked for `background`: each job returns its ticket at once. */
  background: boolean;
  /** Forwards one renet event of this call, for the `event` line tagged with its tool call id. */
  onEvent: (event: RenetEvent) => void;
  abortSignal?: AbortSignal;
}

/**
 * What the AI tools run against, set by the loop host from the request's
 * verified session and never from the request body.
 */
export interface AiToolContext {
  /** The principal the account server resolved for the session. */
  principal: SessionPrincipal;
  /** The session config every call resolves its target in and runs against. */
  config: RdcConfig;
  /** The agent grant a grant-bound chat runs under; absent for a chat bound to none. */
  agentGrant?: AgentGrantOverrides;
  /** Dispatches an authorized command; the loop host passes `dispatchCommand` with its executor. */
  run: (run: AiToolRun) => Promise<DispatchOutcome>;
  /** The enforcement point of `decide`; the executor's own (`ServeDeps.authorize`) when a route passes it, else `authorize`. */
  authorize?: typeof authorize;
  /** Receives every renet event a call streams, with the call's id. */
  onEvent?: (toolCallId: string, event: RenetEvent) => void;
  /** The chat's autonomy gate and approval grants (autonomy.ts, approvals.ts); absent: `decide()` alone. */
  gate?: AiToolGate;
  /** The conversation's stored results (result-store.ts); absent: views carry no handle. */
  results?: ResultScope;
}

/** One call `decide()` allowed, as the autonomy gate reads it. */
export interface AiGateCall {
  /** The model's id of the call; joins the judge's audit record to the run (`<conversation>:<toolCallId>`). */
  toolCallId: string;
  command: AiApprovalCommand;
  entry: ContractCommand;
  target: DecisionTarget;
  risk: AiApprovalRisk;
}

/** The seam a chat host lends the tools: the mode's hold, and the grants approved tokens left. */
export interface AiToolGate {
  /** Whether the conversation's mode holds a call `decide()` allowed; null runs it. */
  hold(call: AiGateCall): Promise<{ code: string; reason: string } | null>;
  /** Consume the grant an approval left for exactly this command; false when there is none. */
  takeGrant(command: AiApprovalCommand): boolean;
  /**
   * The fix hold of a call in a fix conversation (autonomy.ts `fixHold`), read before any grant is
   * spent; absent or null outside a fix conversation.
   */
  fixHold?(call: AiGateCall): Promise<{ code: string; reason: string } | null>;
}

/** The result a tool hands back to the model. */
export type AiToolResult =
  | {
      /**
       * `warnings`: the command exited non-zero only because its result reports warnings
       * (`isWarningsOnlyRun`), so the model reads findings to report, not a crash.
       */
      status: 'ok' | 'warnings' | 'failed';
      exitCode: number;
      errorCode?: string;
      /** The compact view of the command's printed output, fenced (tool-results.ts). */
      output: string;
      /** The stored result's handle, for `result_query`. */
      handle?: string;
      /** Row count of the main table; absent for a result that is not a table. */
      rows?: number;
      /** The raw printed output, for the page only: {@link modelOutputOf} keeps it from the model. */
      raw?: string;
      /** The bounded first lines of the view, which the page sends back and the stored reply keeps. */
      summary?: string;
    }
  | {
      /** `decide()` refused it, or `prepareCommand` did (`COMMAND_REJECTED`); nothing ran. */
      status: 'refused';
      code: string;
      reason: string;
      next?: DecisionNext;
    }
  | {
      /** `decide()` answered `needs_confirmation`, or the mode held the call; nothing ran and the turn ends. */
      status: 'approval_required';
      code: string;
      reason: string;
      next?: DecisionNext;
      /** The exact command an approval covers; the approval token is bound to its hash. */
      command: AiApprovalCommand;
      risk: AiApprovalRisk;
    };

/** The code of a call refused before policy: an undeclared field, or one `prepareCommand` refused. */
export const COMMAND_REJECTED = 'COMMAND_REJECTED';

/** The opt-ins of an agent bound to no grant: none, so `decide()` sees `source: 'none'`. */
export const NO_GRANT: AgentGrantOverrides = { allowGrandRepos: false, allowClusterOps: false };

/** The registry fields a tool call needs (a subset of McpToolEntry). */
export interface AiToolSpec {
  /** Registry tool name, e.g. "repo_up". */
  name: string;
  /** The contract pathKey the tool runs, e.g. "repo up". */
  command: string;
  /** The tool may start a machine job, so it takes the `background` field. */
  attachWindow: boolean;
  /** JSON Schema of the tool arguments; its `properties` are the only fields a call may carry. */
  inputSchema: Record<string, unknown>;
}

/** The first input field the tool's registry schema does not declare, or undefined. */
function undeclaredField(spec: AiToolSpec, input: Record<string, unknown>): string | undefined {
  const declared = (spec.inputSchema.properties ?? {}) as Record<string, unknown>;
  return Object.keys(input).find((key) => !Object.hasOwn(declared, key));
}

/**
 * Split a tool input into the contract's positionals and options, and the
 * background ask, which only a tool with an attach window takes.
 */
export function requestOf(
  spec: AiToolSpec,
  entry: ContractCommand,
  input: Record<string, unknown>
): { params: Record<string, unknown>; positionals: Record<string, unknown>; background: boolean } {
  const positionalNames = new Set(entry.positionals.map((p) => p.name));
  const optionByKey = new Map(entry.options.map((o) => [o.long.replaceAll('-', '_'), o.long]));
  const params: Record<string, unknown> = { ...VIEW_SWITCHES[spec.name] };
  const positionals: Record<string, unknown> = {};
  let background = false;
  for (const [key, value] of Object.entries(input)) {
    if (positionalNames.has(key)) positionals[key] = value;
    else if (optionByKey.has(key)) params[optionByKey.get(key) as string] = value;
    else if (key === BACKGROUND_FIELD && spec.attachWindow) background = value === true;
    // Declared in the schema but neither a positional, an option nor a usable background ask (an undeclared field never reaches here: prepareCall refuses it first); passed on under its own name so prepareCommand refuses it as a smuggled flag.
    else params[key] = value;
  }
  return { params, positionals, background };
}

/** The ref or machine a command names, by flag or by positional (the executor route's own rule). */
export function targetFrom(
  option: string | null,
  positional: string | null,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>
): string | undefined {
  const fromFlag = option ? params[option] : undefined;
  if (typeof fromFlag === 'string') return fromFlag;
  const fromPositional = positional ? positionals[positional] : undefined;
  return typeof fromPositional === 'string' ? fromPositional : undefined;
}

/** The first target field (ref or machine, by flag or positional) a call carries as a non-string, or undefined. */
function nonStringTarget(
  entry: ContractCommand,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>
): string | undefined {
  const fields: [string | null, Record<string, unknown>][] = [
    [entry.repoOption, params],
    [entry.repoPositional, positionals],
    [entry.machineOption, params],
    [entry.machinePositional, positionals],
  ];
  for (const [name, bag] of fields) {
    if (name && bag[name] !== undefined && typeof bag[name] !== 'string') return name;
  }
  return undefined;
}

/** The text a run hands the model: what the command printed, else renet's output, then any error. */
function printedOf(outcome: DispatchOutcome): string | undefined {
  return outcome.stdoutBytes === undefined
    ? [outcome.stdout, outcome.result.stdout].find((text) => text !== undefined && text !== '')
    : `[${outcome.stdoutBytes.byteLength} bytes of binary output]`;
}

/** How a dispatched call ended: a success, a warnings-only result read from its envelope, or a failure. */
export function runStatusOf(outcome: DispatchOutcome): 'ok' | 'warnings' | 'failed' {
  if (outcome.result.success) return 'ok';
  return isWarningsOnlyRun(printedOf(outcome), outcome.result.exitCode) ? 'warnings' : 'failed';
}

/** What the call printed; a failure adds its error and stderr, a warnings-only result does not. */
function printedOutput(outcome: DispatchOutcome, status: 'ok' | 'warnings' | 'failed'): string {
  const failure = status === 'failed' ? [outcome.result.error, outcome.stderr] : [];
  return [printedOf(outcome), ...failure].filter(Boolean).join('\n');
}

/**
 * A checked call, or the refusal of one the contract or `prepareCommand` will not run: an unknown
 * command, an undeclared field or flag, a missing required positional or mandatory option, a value
 * outside an option's choices or its format (contract-values.ts), and, given the session config, a
 * machine or repository that config does not hold (config-refs.ts). A run passes no config here:
 * an unresolved target is a decide() input (the table's `unresolved` state), so `decideCall` asks
 * policy first and answers an unknown name only for a call policy did not refuse.
 */
function prepareCall(
  spec: AiToolSpec,
  input: Record<string, unknown>,
  config: RdcConfig | undefined
): { prepared: PreparedCommand; request: ReturnType<typeof requestOf> } | AiToolResult {
  const known = getCommand(spec.command);
  if (!known) {
    return {
      status: 'refused',
      code: COMMAND_REJECTED,
      reason: `There is no "rdc ${spec.command}" command.`,
    };
  }
  const extra = undeclaredField(spec, input);
  if (extra !== undefined) {
    return {
      status: 'refused',
      code: COMMAND_REJECTED,
      reason: `The ${spec.name} tool has no ${extra} field.`,
    };
  }
  const request = requestOf(spec, known, input);
  // authorize() reads the target as a string, so a ref of another type would be run unauthorized.
  const badTarget = nonStringTarget(known, request.params, request.positionals);
  if (badTarget !== undefined) {
    return {
      status: 'refused',
      code: COMMAND_REJECTED,
      reason: `The ${badTarget} field of the ${spec.name} tool must be a string.`,
    };
  }
  let prepared: PreparedCommand;
  try {
    prepared = prepareCommand(spec.command, request.params, request.positionals);
  } catch (error) {
    if (!(error instanceof CommandRejected)) throw error;
    return { status: 'refused', code: COMMAND_REJECTED, reason: error.message };
  }
  const unknownRef =
    config && unknownRefProblem(known, request.params, request.positionals, config);
  if (unknownRef) return { status: 'refused', code: COMMAND_REJECTED, reason: unknownRef };
  return { prepared, request };
}

/**
 * The exact command a tool call names, checked as a call of it would be (the contract, the
 * declared fields, the target types, `prepareCommand`, and the machine and repository names of
 * `config` when one is given), or why it would be refused. Nothing runs and no policy is asked: a
 * suggested command (suggest.ts) is decided only when it is run.
 */
export function checkedCommandOf(
  spec: AiToolSpec,
  input: Record<string, unknown>,
  config?: RdcConfig
): { command: AiApprovalCommand } | { reason: string } {
  const checked = prepareCall(spec, input, config);
  if ('status' in checked) return { reason: 'reason' in checked ? checked.reason : checked.status };
  const { prepared, request } = checked;
  return {
    command: {
      pathKey: prepared.entry.pathKey,
      params: request.params,
      positionals: request.positionals,
    },
  };
}

/**
 * The target a call names, by flag or positional. A command that makes a new grand repo
 * (`repo create`) names it by its own positional, which decide()'s create rule reads, and its
 * `--datastore` carries the ops-VM test when no machine is named.
 */
export function callTargetRef(
  entry: ContractCommand,
  { params, positionals }: Pick<ReturnType<typeof requestOf>, 'params' | 'positionals'>,
  machine: string | undefined
): TargetRef {
  const created = entry.createsGrand?.namePositional ?? null;
  const ref =
    targetFrom(entry.repoOption, entry.repoPositional, params, positionals) ??
    targetFrom(null, created, params, positionals);
  const datastore = entry.createsGrand ? targetFrom('datastore', null, params, {}) : undefined;
  return {
    ...(ref ? { ref } : {}),
    ...(machine ? { machine } : {}),
    subject: clusterSubjectOf(entry, positionals),
    ...(datastore ? { datastore } : {}),
  };
}

/** authorize() for one call; null on `allow`, the `PolicyDenied` decision otherwise. */
function policyAnswer(
  ctx: AiToolContext,
  entry: ContractCommand,
  target: DecisionTarget,
  machineName: string | undefined,
  granted: boolean
): PolicyDenied['decision'] | null {
  try {
    (ctx.authorize ?? authorize)({
      principal: ctx.principal,
      commandPath: entry.pathKey,
      config: ctx.config,
      target,
      machineName,
      // The agent principal: authorize() makes the principal an agent exactly when a grant is passed.
      agentGrant: ctx.agentGrant ?? NO_GRANT,
      ...(granted ? { confirmation: { granted: true } } : {}),
    });
    return null;
  } catch (error) {
    if (!(error instanceof PolicyDenied)) throw error;
    return error.decision;
  }
}

/**
 * The refusal a call gets before any hold or grant: policy's, keeping its decision code (an unknown
 * name only adds its note, so a typo is still named), else an unknown machine or repository's.
 */
function refusalFirst(
  decision: PolicyDenied['decision'] | null,
  unknownRef: string | false | undefined
): AiToolResult | null {
  if (decision && decision.verdict !== 'needs_confirmation') {
    const { code, reason, next } = decision;
    const said = unknownRef ? `${reason} ${unknownRef}` : reason;
    return { status: 'refused', code, reason: said, ...(next ? { next } : {}) };
  }
  return unknownRef ? { status: 'refused', code: COMMAND_REJECTED, reason: unknownRef } : null;
}

/**
 * The answer for a prepared call: null when it may run, the refusal or approval request otherwise.
 * `decide()` answers first; a confirmation it asks for, or a hold the mode places on a call it
 * allowed, is satisfied only by a grant an approved token left for exactly this command, consumed
 * here so it runs once.
 */
async function decideCall(
  ctx: AiToolContext,
  prepared: PreparedCommand,
  request: ReturnType<typeof requestOf>,
  toolCallId: string
): Promise<AiToolResult | null> {
  const { entry } = prepared;
  const { params, positionals } = request;
  const machineName = targetFrom(entry.machineOption, entry.machinePositional, params, positionals);
  const target = await resolveExecutorTarget(
    entry,
    callTargetRef(entry, request, machineName),
    ctx.config
  );
  const command: AiApprovalCommand = { pathKey: entry.pathKey, params, positionals };
  const risk = riskOf({
    severity: entry.severity,
    preview: isPreviewRun(entry, params),
    target,
    readsGrandOnly: entry.readsGrandOnly === true,
  });
  const held = (code: string, reason: string, next?: DecisionNext): AiToolResult => ({
    status: 'approval_required',
    code,
    reason,
    ...(next ? { next } : {}),
    command,
    risk,
  });

  const decision = policyAnswer(ctx, entry, target, machineName, false);
  const refused = refusalFirst(
    decision,
    ctx.config && unknownRefProblem(entry, params, positionals, ctx.config)
  );
  if (refused) return refused;
  // A fix hold is read before any grant is spent, a policy confirmation's included: a grant an
  // approval token left never stands in for a data-loss card or a team admin's plan approval.
  const call: AiGateCall = { toolCallId, command, entry, target, risk };
  const fixHeld = await ctx.gate?.fixHold?.(call);
  if (fixHeld) return held(fixHeld.code, fixHeld.reason);
  if (decision) {
    if (!ctx.gate?.takeGrant(command)) return held(decision.code, decision.reason, decision.next);
    const confirmed = policyAnswer(ctx, entry, target, machineName, true);
    if (!confirmed) return null;
    return { status: 'refused', code: confirmed.code, reason: confirmed.reason };
  }
  return grantedOrHeld(ctx, command, await ctx.gate?.hold(call), held);
}

/**
 * A mode's hold on a call `decide()` allowed: none runs it, a grant an approved token left for
 * exactly this command runs it once, and a fix hold (data loss, team admin) is never cleared by a
 * grant, only by the fix run context.
 */
function grantedOrHeld(
  ctx: AiToolContext,
  command: AiApprovalCommand,
  hold: { code: string; reason: string } | null | undefined,
  held: (code: string, reason: string) => AiToolResult
): AiToolResult | null {
  if (!hold) return null;
  if (UNGRANTABLE_HOLDS.has(hold.code)) return held(hold.code, hold.reason);
  if (ctx.gate?.takeGrant(command)) return null;
  return held(hold.code, hold.reason);
}

/** Run one tool call through the executor's path. */
export async function runAiTool(
  ctx: AiToolContext,
  spec: AiToolSpec,
  input: Record<string, unknown>,
  call: { toolCallId: string; abortSignal?: AbortSignal }
): Promise<AiToolResult> {
  const checked = prepareCall(spec, input, undefined);
  if ('status' in checked) return checked;
  const { prepared, request } = checked;
  const held = await decideCall(ctx, prepared, request, call.toolCallId);
  if (held) return held;

  const outcome = await ctx.run({
    prepared,
    background: request.background,
    onEvent: (event) => ctx.onEvent?.(call.toolCallId, event),
    ...(call.abortSignal ? { abortSignal: call.abortSignal } : {}),
  });
  const { result } = outcome;
  const status = runStatusOf(outcome);
  return {
    status,
    exitCode: result.exitCode,
    ...(result.errorCode ? { errorCode: result.errorCode } : {}),
    ...shapeOutput(printedOutput(outcome, status), {
      tool: spec.name,
      input,
      status,
      ...(ctx.results ? { results: ctx.results } : {}),
    }),
  };
}

/** The registry entries the AI may call: the ones the executor serves. */
function aiToolEntries(): readonly McpToolEntry[] {
  return listProxyTools();
}

/** The read-only tool that serves the CLI contract's `--help` text (R19 of PLAN-ui-findings-docs-proof). */
export const DESCRIBE_COMMAND_TOOL = 'describe_command';

/** The tool reads the bundled contract and runs nothing, so it carries the severity of a read. */
export const DESCRIBE_COMMAND_SEVERITY = 'none' as const;

const DESCRIBE_COMMAND_DESCRIPTION =
  'Returns the `--help` text of a CLI command or command group from the CLI contract: usage, options, examples and the group line. For a group it lists the commands under it; for an unknown path it names the nearest group, otherwise it lists every group. Runs nothing and reads no machine.';

const DescribeCommandInputSchema = z.strictObject({ path: z.string().min(1).max(200) });

/** What `describe_command` answers: the kind of path it found and its help text. */
export interface DescribeAnswer {
  status: 'ok';
  kind: 'command' | 'group' | 'unknown';
  /** The normalized path asked for (without the leading `rdc`). */
  path: string;
  /** The help text the model reads. */
  text: string;
}

const pathTokens = (path: string): string[] =>
  path
    .trim()
    .split(/\s+/)
    .filter((token) => token !== '');

/** The usage line of a command: `rdc <path> <required> [optional] [options]`. */
function usageOf(command: ContractCommand): string {
  const positionals = command.positionals.map((p) => {
    const name = `${p.name}${p.variadic ? '...' : ''}`;
    return p.required ? `<${name}>` : `[${name}]`;
  });
  const options = command.options.length > 0 ? ['[options]'] : [];
  return ['rdc', ...command.path, ...positionals, ...options].join(' ');
}

/** The group line of a top-level group: its short form and the longer form. */
function groupLineOf(name: string): string {
  const group = CLI_CONTRACT.groups.find((g) => g.name === name);
  return group ? `${group.groupDescriptionShort}\n${group.groupDescription}` : '';
}

/** A titled block of indented lines; empty when there are none. */
function section(title: string, rows: string[]): string[] {
  return rows.length > 0 ? ['', `${title}:`, ...rows.map((row) => `  ${row}`)] : [];
}

function commandText(command: ContractCommand): string {
  const group = groupLineOf(command.path[0]);
  return [
    usageOf(command),
    '',
    command.summary,
    command.label,
    ...section(
      'Arguments',
      command.positionals.map((p) => `${p.name}  ${p.label}`)
    ),
    ...section(
      'Options',
      command.options.map((o) => `${o.flags}  ${o.label}`)
    ),
    ...section(
      'Examples',
      (command.examples ?? []).map((e) => `${e.command}  (${e.label})`)
    ),
    ...(group ? ['', `Group ${command.path[0]}: ${group}`] : []),
  ].join('\n');
}

/** The commands under a path prefix, each with its summary. */
function childrenOf(prefix: string[]): ContractCommand[] {
  const key = `${prefix.join(' ')} `;
  return CLI_CONTRACT.commands.filter((c) => c.pathKey.startsWith(key));
}

function groupText(prefix: string[], children: ContractCommand[]): string {
  const lines: string[] = [];
  const line = groupLineOf(prefix[0]);
  if (line) lines.push(line, '');
  lines.push(`Commands under rdc ${prefix.join(' ')}:`);
  for (const c of children) lines.push(`  ${usageOf(c)}  ${c.summary}`);
  return lines.join('\n');
}

/** Edit distance, for the nearest group of a misspelt first word. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

/** The longest leading part of the path that has commands under it, else the closest group name. */
function nearestPrefix(tokens: string[]): string[] | undefined {
  for (let n = tokens.length; n >= 1; n--) {
    const prefix = tokens.slice(0, n);
    if (childrenOf(prefix).length > 0) return prefix;
  }
  const first = tokens[0]?.toLowerCase() ?? '';
  const ranked = CLI_CONTRACT.groups
    .map((g) => ({ name: g.name, d: distance(first, g.name) }))
    .sort((a, b) => a.d - b.d);
  const best = ranked[0];
  return best && best.d <= Math.max(2, Math.floor(first.length / 3)) ? [best.name] : undefined;
}

/**
 * The `--help` text of a command or group path, read from the bundled CLI contract: a command's
 * usage, options and examples with its group line, a group's line with its commands, or, for an
 * unknown path, the nearest group (else the list of groups).
 */
export function describeCommand(path: string): DescribeAnswer {
  const tokens = pathTokens(path);
  if (tokens[0] === 'rdc') tokens.shift();
  const key = tokens.join(' ');
  const command = getCommand(key);
  if (command) return { status: 'ok', kind: 'command', path: key, text: commandText(command) };
  const children = tokens.length > 0 ? childrenOf(tokens) : [];
  if (children.length > 0) {
    return { status: 'ok', kind: 'group', path: key, text: groupText(tokens, children) };
  }
  const nearest = tokens.length > 0 ? nearestPrefix(tokens) : undefined;
  const nearestChildren = nearest ? childrenOf(nearest) : [];
  if (nearest && nearestChildren.length > 0) {
    const lead = `There is no "rdc ${key}" command. The nearest group is "${nearest.join(' ')}".`;
    return {
      status: 'ok',
      kind: 'unknown',
      path: key,
      text: `${lead}\n\n${groupText(nearest, nearestChildren)}`,
    };
  }
  const groups = CLI_CONTRACT.groups.map((g) => `  ${g.name}  ${g.groupDescriptionShort}`);
  return {
    status: 'ok',
    kind: 'unknown',
    path: key,
    text: `There is no "rdc ${key}" command or group. The groups are:\n${groups.join('\n')}`,
  };
}

/** The AI SDK tool serving {@link describeCommand}; it runs no command and needs no policy decision. */
function describeCommandTool() {
  return tool({
    description: DESCRIBE_COMMAND_DESCRIPTION,
    inputSchema: DescribeCommandInputSchema,
    execute: ({ path }) => Promise.resolve(describeCommand(path)),
  });
}

/** The AI SDK tool set of one chat, keyed by registry tool name. */
export function buildAiTools(ctx: AiToolContext): ToolSet {
  const tools: ToolSet = { [DESCRIBE_COMMAND_TOOL]: describeCommandTool() };
  for (const entry of aiToolEntries()) {
    tools[entry.name] = tool({
      description: entry.description,
      inputSchema: jsonSchema<Record<string, unknown>>(entry.inputSchema),
      execute: (input, options) =>
        runAiTool(ctx, entry, input, {
          toolCallId: options.toolCallId,
          ...(options.abortSignal ? { abortSignal: options.abortSignal } : {}),
        }),
      toModelOutput: ({ output }) => modelOutputOf(output),
    });
  }
  return tools;
}

function isApprovalResult(output: unknown): boolean {
  return (output as { status?: unknown } | null)?.status === 'approval_required';
}

/** The approval request a tool result carries, or null for any other result. */
export function approvalResultOf(
  output: unknown
): Extract<AiToolResult, { status: 'approval_required' }> | null {
  return isApprovalResult(output)
    ? (output as Extract<AiToolResult, { status: 'approval_required' }>)
    : null;
}

/** A stop condition that ends the turn after a step whose tool results include an approval request. */
export const stopOnApproval: StopCondition<ToolSet> = ({ steps }) =>
  steps.at(-1)?.toolResults.some((part) => isApprovalResult(part.output)) ?? false;

/**
 * The `tool_result` event of one tool result that is not an approval request (the loop turns an
 * approval request into `approval_required` with the token it issues).
 */
export function toolResultEventOf(part: { toolCallId: string; output: unknown }): AiEvent {
  const status = (part.output as { status?: unknown } | null)?.status;
  return {
    type: 'tool_result',
    toolCallId: part.toolCallId,
    ok: status === 'ok',
    ...(status === 'warnings' ? { warnings: true } : {}),
    output: part.output,
  };
}
