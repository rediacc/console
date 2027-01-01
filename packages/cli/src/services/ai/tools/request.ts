/** Reading one tool call: the registry input split into the contract's request, its target, and the checked command. */

import { fieldsInstead } from '@rediacc/shared/ai/meant';
import { AI_TOOL_VIEWS } from '@rediacc/shared/ai/suggestion';
import { type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import { inDeclaredOrder } from '@rediacc/shared/cli-contract/call-words';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { parseRef } from '@rediacc/shared/ref';
import { actsOnAccount } from '../../policy/account-effect.js';
import { destinationOf, type TargetRef } from '../../policy/target.js';
import {
  CommandRejected,
  type PreparedCommand,
  prepareCommand,
} from '../../serve/command-dispatch.js';
import { clusterSubjectOf } from '../../serve/policy.js';
import { unknownRefProblem } from '../config-refs.js';
import { COMMAND_REJECTED } from '../guards/pipeline.js';
import type { AiToolResult, AiToolSpec } from './types.js';

/** The tool input field that asks for `--background`; not a contract option. */
export const BACKGROUND_FIELD = 'background';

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

/** The fields of a tool as the chat offers them: without `confirm`, which only the MCP servers take. */
function chatFieldsOf(spec: AiToolSpec): string[] {
  return Object.keys(spec.inputSchema.properties ?? {}).filter((name) => name !== 'confirm');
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
  const given: Record<string, unknown> = {};
  let background = false;
  for (const [key, value] of Object.entries(input)) {
    if (positionalNames.has(key)) given[key] = value;
    else if (optionByKey.has(key)) params[optionByKey.get(key) as string] = value;
    else if (key === BACKGROUND_FIELD && spec.attachWindow) background = value === true;
    // Declared in the schema but neither a positional, an option nor a usable background ask (an undeclared field never reaches here: prepareCall refuses it first); passed on under its own name so prepareCommand refuses it as a smuggled flag.
    else params[key] = value;
  }
  return { params, positionals: inDeclaredOrder(entry, given), background };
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

/**
 * A checked call, or the refusal of one the contract or `prepareCommand` will not run: an unknown
 * command, an undeclared field or flag, a missing required positional or mandatory option, a value
 * outside an option's choices or its format (contract-values.ts), and, given the session config, a
 * machine or repository that config does not hold (config-refs.ts). A run passes no config here:
 * an unresolved target is a decide() input (the table's `unresolved` state), so `decideCall` asks
 * policy first and answers an unknown name only for a call policy did not refuse.
 */
export function prepareCall(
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
      reason: `The ${spec.name} tool has no ${extra} field${fieldsInstead(extra, chatFieldsOf(spec))}.`,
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
 * The repo a creating call that can rename its result makes (`backup restore`): the `--as` value,
 * else the name inside the artifact ref (`repo[:tag][@place]`), the CLI's own rule.
 */
function restoredName(
  nameOption: string,
  namePositional: string | null,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>
): string | undefined {
  const renamed = targetFrom(nameOption, null, params, positionals);
  if (renamed) return renamed;
  const artifact = targetFrom(null, namePositional, params, positionals);
  if (artifact === undefined) return undefined;
  try {
    return parseRef(artifact).name;
  } catch {
    return artifact;
  }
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
  const nameOption = entry.createsGrand?.nameOption ?? null;
  const ref = nameOption
    ? restoredName(nameOption, created, params, positionals)
    : (targetFrom(entry.repoOption, entry.repoPositional, params, positionals) ??
      targetFrom(null, created, params, positionals));
  const datastore = entry.createsGrand ? targetFrom('datastore', null, params, {}) : undefined;
  return {
    ...(ref ? { ref } : {}),
    ...(machine ? { machine } : {}),
    ...destinationOf(entry.pathKey, params),
    subject: clusterSubjectOf(entry, positionals),
    ...(datastore ? { datastore } : {}),
    ...(actsOnAccount(entry.pathKey, params) ? { onAccount: true } : {}),
  };
}
