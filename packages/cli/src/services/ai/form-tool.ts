/**
 * The `ask_form` tool (agent/plans/PLAN-ai-ask-form.md D2): the model names one or several rdc
 * commands with what it can prefill, and the executor checks the whole form before any card shows.
 *
 * The check runs in the serve tool host, beside the registry tools, because it needs the chat's
 * config, principal and policy, which the schema-only UI tools (ui-tools.ts) never see. For every
 * command, in order: the shared contract rules of `formInputProblems` (an rdc command, one the
 * executor can run, no secret positional, declared fields only, values that fit their fields, no
 * prefilled secret, sound links); then every prefilled machine or repository name is one the session
 * config holds (`unknownRefProblem`), except a name an earlier command of the same form creates
 * through a link (`machine add <name>` linked to `machine setup <name>`); then `authorize()` as the
 * agent principal on the prefilled target answers `allow` or `needs_confirmation`. A mandatory field
 * left empty is not a problem (R2): the user may fill it, and a command still missing one is reported
 * `not_run` after the submit.
 *
 * A refusal answers the model inside the same step with every problem, so it can correct the call,
 * and no card shows. A clean check answers {@link FORM_SHOWN}; {@link stopOnForm} ends the turn after
 * that step, and the loop turns the call into the typed `form` event with the token the host mints
 * (ui-tools.ts `uiEventOf`, form-ledger.ts). Nothing runs here: the submit is the approval, and the
 * form route rechecks the user's final values (AF3).
 */

import {
  AI_ASK_FORM_TOOL,
  type AskFormInput,
  AskFormInputSchema,
  type FormCommandEntry,
  formInputProblems,
} from '@rediacc/shared/ai/form';
import { type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import { type StopCondition, type ToolSet, tool } from 'ai';
import type { TargetRef } from '../policy/target.js';
import {
  type AgentGrantOverrides,
  authorize,
  clusterSubjectOf,
  PolicyDenied,
  resolveExecutorTarget,
} from '../serve/policy.js';
import { unknownRefProblem } from './config-refs.js';
import type { AiToolContext } from './tools.js';

export const ASK_FORM_TOOL = AI_ASK_FORM_TOOL;

/** The code of a form the executor refused to show. */
export const AI_FORM_REFUSED = 'AI_FORM_REFUSED';

/** What `ask_form` answers within its own step when the card shows; the turn stops before the model reads it. */
export const FORM_SHOWN = { status: 'form_shown' } as const;

/** What `ask_form` answers the model. */
export type AskFormResult =
  | typeof FORM_SHOWN
  | { status: 'refused'; code: typeof AI_FORM_REFUSED; problems: string[] };

/** What the form check runs against: the chat's verified session, never the request body. */
export interface AiFormToolContext
  extends Pick<AiToolContext, 'principal' | 'config' | 'agentGrant' | 'authorize'> {}

/** The opt-ins of an agent bound to no grant: none, so `decide()` sees `source: 'none'`. */
const NO_GRANT: AgentGrantOverrides = { allowGrandRepos: false, allowClusterOps: false };

const ASK_FORM_DESCRIPTION =
  'Puts a form to the user for one or several rdc commands (pathKey such as "machine add"), each in its own section, prefilled with the values the conversation already shows (keyed by option long name or positional name). The user edits, skips a section, or cancels with a reason; nothing runs until the user submits, and the submit approves exactly the commands it sends. A secret field (a token, a password) is never prefilled: the user types it, and its value is reported back only as "provided" or "empty". `links` joins fields of different commands that must hold one value, such as the name of `machine add` and of `machine setup`. The form is checked against the contract, the config and the policy before it shows; a refusal lists every problem to correct.';

const entryOf = (pathKey: string): FormCommandEntry | undefined => getCommand(pathKey);

const asString = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** A command's prefill split into the contract's positionals and options, as a dispatch takes them. */
function splitValues(
  entry: ContractCommand,
  values: Record<string, unknown>
): { params: Record<string, unknown>; positionals: Record<string, unknown> } {
  const positionalNames = new Set(entry.positionals.map((p) => p.name));
  const params: Record<string, unknown> = {};
  const positionals: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(values)) {
    if (positionalNames.has(name)) positionals[name] = value;
    else params[name] = value;
  }
  return { params, positionals };
}

/** Whether a field of a command is a machine or repository target the contract binds. */
function isTargetField(entry: ContractCommand, field: string): boolean {
  return [entry.machineOption, entry.machinePositional, entry.repoOption, entry.repoPositional]
    .filter((name): name is string => name !== null)
    .includes(field);
}

/**
 * The target fields of command `index` a link joins to a plain field of an earlier command: a name
 * the form itself creates (`machine add <name>` before `machine setup <name>`), which the config
 * cannot hold yet.
 */
function createdInForm(input: AskFormInput, index: number): Set<string> {
  const created = new Set<string>();
  for (const group of input.links ?? []) {
    const createsEarlier = group.some((ref) => {
      const earlier =
        ref.command < index ? getCommand(input.commands[ref.command]?.pathKey ?? '') : undefined;
      return earlier !== undefined && !isTargetField(earlier, ref.field);
    });
    if (!createsEarlier) continue;
    for (const ref of group) if (ref.command === index) created.add(ref.field);
  }
  return created;
}

/** The target `decide()` reads of a prefill: the ref, the machine, the cluster subject, the datastore. */
function targetRefOf(
  entry: ContractCommand,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>,
  machine: string | undefined
): TargetRef {
  const pick = (option: string | null, positional: string | null): string | undefined =>
    asString(option ? params[option] : undefined) ??
    asString(positional ? positionals[positional] : undefined);
  const ref =
    pick(entry.repoOption, entry.repoPositional) ??
    pick(null, entry.createsGrand?.namePositional ?? null);
  const datastore = entry.createsGrand ? asString(params.datastore) : undefined;
  return {
    ...(ref ? { ref } : {}),
    ...(machine ? { machine } : {}),
    subject: clusterSubjectOf(entry, positionals),
    ...(datastore ? { datastore } : {}),
  };
}

/** Why `authorize()` as the agent refuses a command's prefilled target, or null when it may show. */
async function policyProblem(
  ctx: AiFormToolContext,
  at: string,
  entry: ContractCommand,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>
): Promise<string | null> {
  const machineName =
    asString(entry.machineOption ? params[entry.machineOption] : undefined) ??
    asString(entry.machinePositional ? positionals[entry.machinePositional] : undefined);
  const target = await resolveExecutorTarget(
    entry,
    targetRefOf(entry, params, positionals, machineName),
    ctx.config
  );
  try {
    (ctx.authorize ?? authorize)({
      principal: ctx.principal,
      commandPath: entry.pathKey,
      config: ctx.config,
      target,
      machineName,
      // The agent principal: authorize() makes the principal an agent exactly when a grant is passed.
      agentGrant: ctx.agentGrant ?? NO_GRANT,
    });
    return null;
  } catch (error) {
    if (!(error instanceof PolicyDenied)) throw error;
    // A confirmation the policy asks for is what the submit gives; anything else never shows.
    if (error.decision.verdict === 'needs_confirmation') return null;
    return `${at} is refused by policy: ${error.decision.reason}`;
  }
}

/** Why the config or the policy refuses one command of a contract-clean form. */
async function sessionProblems(
  ctx: AiFormToolContext,
  input: AskFormInput,
  index: number
): Promise<string[]> {
  const command = input.commands[index];
  const entry = command ? getCommand(command.pathKey) : undefined;
  if (!command || !entry) return [];
  const at = `command ${index + 1} (${command.pathKey})`;
  const { params, positionals } = splitValues(entry, command.values ?? {});
  const created = createdInForm(input, index);
  const checked = (bag: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(bag).filter(([name]) => !created.has(name)));
  const unknownRef = unknownRefProblem(entry, checked(params), checked(positionals), ctx.config);
  // An unknown name resolves `unresolved`, which decide() treats as a grand: the name is the problem.
  if (unknownRef) return [`${at}: ${unknownRef}`];
  const refused = await policyProblem(ctx, at, entry, params, positionals);
  return refused ? [refused] : [];
}

/**
 * Every problem of an `ask_form` input (D2): the tool schema, the contract (`formInputProblems`),
 * then per command the config names and the agent's policy. An empty list is a form that may show.
 */
export async function checkAskForm(ctx: AiFormToolContext, raw: unknown): Promise<string[]> {
  const parsed = AskFormInputSchema.safeParse(raw);
  if (!parsed.success) {
    return parsed.error.issues.map((issue) =>
      issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message
    );
  }
  const input = parsed.data;
  const contract = formInputProblems(input, entryOf);
  if (contract.length > 0) return contract;
  const problems: string[] = [];
  for (let index = 0; index < input.commands.length; index++) {
    problems.push(...(await sessionProblems(ctx, input, index)));
  }
  return problems;
}

/** The `ask_form` tool of one chat, checked against its session before any card shows. */
export function buildFormTool(ctx: AiFormToolContext): ToolSet {
  return {
    [ASK_FORM_TOOL]: tool({
      description: ASK_FORM_DESCRIPTION,
      inputSchema: AskFormInputSchema,
      execute: async (input): Promise<AskFormResult> => {
        const problems = await checkAskForm(ctx, input);
        return problems.length > 0
          ? { status: 'refused', code: AI_FORM_REFUSED, problems }
          : FORM_SHOWN;
      },
    }),
  };
}

/** Whether a tool output is the answer of a shown form. */
export function isFormShown(output: unknown): boolean {
  return (output as { status?: unknown } | null)?.status === FORM_SHOWN.status;
}

/** A stop condition that ends the turn after a step that put a form card to the user. */
export const stopOnForm: StopCondition<ToolSet> = ({ steps }) =>
  steps
    .at(-1)
    ?.toolResults.some((part) => part.toolName === ASK_FORM_TOOL && isFormShown(part.output)) ??
  false;
