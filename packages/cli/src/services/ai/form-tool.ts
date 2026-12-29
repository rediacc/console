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
 * A command that is no tool of the chat, or whose contract entry carries an MCP exclusion reason, is
 * refused unless it is on the permit list (GR18 of agent/plans/PLAN-sma-security-first.md, finding M3): what the hosted MCP surface
 * withholds from an agent, a form proposed by the same agent does not hand back. The production list
 * ({@link FORM_PERMIT_LIST}) is the `permit` rows of the signed table; a permit command that passes every check is named in the answer for the permit card.
 *
 * A refusal answers the model inside the same step with every problem, so it can correct the call,
 * and no card shows. A clean check answers {@link FORM_SHOWN}; {@link stopOnForm} ends the turn after
 * that step, and the loop turns the call into the typed `form` event with the token the host mints
 * (ui-tools.ts `uiEventOf`, form-ledger.ts). Nothing runs here: the submit is the approval, and the
 * form route rechecks the user's final values (AF3).
 */

import { AI_CHANGE_LIST_TOOL } from '@rediacc/shared/ai/change-list';
import {
  AI_ASK_FORM_TOOL,
  type AiFormValue,
  type AskFormInput,
  AskFormInputSchema,
  type FormCommandEntry,
  formInputProblems,
} from '@rediacc/shared/ai/form';
import {
  answerProblems,
  askedProblems,
  entryOfForm,
  installProblems,
  layoutAsks,
  OLD_PAGE,
} from '@rediacc/shared/ai/form-asks';
import { type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { type StopCondition, type ToolSet, tool } from 'ai';
import { permitRows } from '../../config/command-reversibility.js';
import { isOpsVmAddress } from '../../utils/ops-vm.js';
import { authorize, PolicyDenied, resolveExecutorTarget } from '../serve/policy.js';
import { deletesWhole } from './approval-card.js';
import { unknownRefProblem } from './config-refs.js';
import { formAsksOf, formBlueprints } from './form-blueprints.js';
import { ASK_FORM_DESCRIPTION } from './form-guidance.js';
import type { KnownNames } from './form-meant.js';
import { askFormSchemaFor } from './form-schema.js';
import { type AiConversationFacts, NO_CONVERSATION_FACTS } from './guards/pipeline.js';
import { isNamedIn } from './guards/provenance.js';
import { PUBLIC_IS_THEIRS, REACH_FIELD, reachOfAnswer } from './reach-guidance.js';
import { type AiToolContext, callTargetRef, NO_GRANT, targetFrom } from './tools.js';

export const ASK_FORM_TOOL = AI_ASK_FORM_TOOL;

/** The code of a form the executor refused to show. */
export const AI_FORM_REFUSED = 'AI_FORM_REFUSED';

/** What `ask_form` answers within its own step when the card shows; the turn stops before the model reads it. */
export const FORM_SHOWN = { status: 'form_shown' } as const;

/**
 * The commands a form may carry although they are withheld from the chat ({@link isWithheld}), by exact
 * pathKey: the `permit` rows of the signed table (PLAN-sma-guardrails GR7). Each runs only when the
 * person submits the form.
 */
export const FORM_PERMIT_LIST: ReadonlySet<string> = Object.freeze(new Set(permitRows()));

/** The options of a permitted command a form does not take, and why. */
const PERMIT_WITHHELD_OPTIONS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'backup strategy set': { retention: 'it decides which backups are deleted' },
};

/** What `ask_form` answers the model. */
export type AskFormResult =
  | typeof FORM_SHOWN
  | {
      status: 'form_shown';
      permit?: number[];
      emptied?: EmptiedField[];
      /** What the user had entered before for a command that did not succeed, by the index of the command. */
      kept?: KeptValues[];
    }
  | { status: 'refused'; code: typeof AI_FORM_REFUSED; problems: string[] };

/** Values the user had entered themselves, for the fields that the model left empty. */
export interface KeptValues {
  command: number;
  values: Record<string, AiFormValue>;
}

/** A prefilled target the form shows empty, by the index of its command. */
export interface EmptiedField {
  command: number;
  field: string;
}

/** What the form check runs against: the chat's verified session, never the request body. */
export interface AiFormToolContext
  extends Pick<
    AiToolContext,
    'principal' | 'config' | 'agentGrant' | 'authorize' | 'askForOriginals'
  > {
  /** What the person wrote and answered; without it no prefilled target is taken as named by them. */
  facts?: AiConversationFacts;
  /** The page said in its sealed request that it draws the questions of an app; an older one says nothing. */
  knowsAsks?: boolean;
}

const entryOf = (pathKey: string): FormCommandEntry | undefined => getCommand(pathKey);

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
 * The fields of command `index` a link joins to the name positional of an earlier command: a name
 * the form itself creates (`machine add <name>` before `machine setup <name>`), which the config
 * cannot hold yet. An option of the earlier command (`--ip`) names nothing the form creates.
 */
function createdInForm(input: AskFormInput, index: number): Set<string> {
  const created = new Set<string>();
  for (const group of input.links ?? []) {
    const createsEarlier = group.some((ref) => {
      const earlier =
        ref.command < index ? getCommand(input.commands[ref.command]?.pathKey ?? '') : undefined;
      return (
        earlier !== undefined &&
        !isTargetField(earlier, ref.field) &&
        earlier.positionals.some((p) => p.name === ref.field)
      );
    });
    if (!createsEarlier) continue;
    for (const ref of group) if (ref.command === index) created.add(ref.field);
  }
  return created;
}

/** Why `authorize()` as the agent refuses a command's prefilled target, or null when it may show. */
async function policyProblem(
  ctx: AiFormToolContext,
  at: string,
  entry: ContractCommand,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>
): Promise<string | null> {
  const machineName = targetFrom(entry.machineOption, entry.machinePositional, params, positionals);
  const target = await resolveExecutorTarget(
    entry,
    callTargetRef(entry, { params, positionals }, machineName),
    ctx.config
  );
  try {
    (ctx.authorize ?? authorize)({
      principal: ctx.principal,
      commandPath: entry.pathKey,
      params,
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
    // In the person's own chat a change of an original, or a new one, is a question to them (tools/run.ts): this form is
    // that question. The policy was asked before the opt-in, so what it closes stays refused.
    if (error.decision.code === 'AGENT_OPT_IN_MISSING' && ctx.askForOriginals) return null;
    return `${at} is refused by policy: ${error.decision.reason}`;
  }
}

/** The commands that are tools of the chat. */
const CHAT_COMMANDS: ReadonlySet<string> = new Set(listProxyTools().map((entry) => entry.command));

/**
 * Whether a command is withheld from the chat: by an exclusion reason of its own, even an empty one, or
 * because it is no tool. The second holds whatever the contract says: a reason on a parent group is not
 * copied to the commands under it.
 */
function isWithheld(entry: ContractCommand): boolean {
  return entry.mcpExcludeReason !== undefined || !CHAT_COMMANDS.has(entry.pathKey);
}

/**
 * Why command `index` is refused for its MCP exclusion (GR18), or null when it carries none or the
 * permit list names its exact pathKey. An unknown pathKey is the contract check's problem.
 */
function exclusionProblem(
  input: AskFormInput,
  index: number,
  permit: ReadonlySet<string>
): string | null {
  const command = input.commands[index];
  const entry = command ? getCommand(command.pathKey) : undefined;
  if (!command || !entry || !isWithheld(entry) || permit.has(entry.pathKey)) return null;
  const at = `command ${index + 1} (${command.pathKey})`;
  if (entry.mcpExcludeReason === undefined) {
    return `${at} is no tool of this chat and a form cannot propose it; give the user its line for a terminal`;
  }
  return `${at} carries an MCP exclusion and a form cannot propose it: ${entry.mcpExcludeReason}; run it from the CLI`;
}

/**
 * The indices of a form's commands that are MCP-excluded and admitted only by the permit list: the
 * commands the page shows as a permit card. Empty with the production list.
 */
export function askFormPermits(raw: unknown, permit: ReadonlySet<string>): number[] {
  const parsed = AskFormInputSchema.safeParse(raw);
  if (!parsed.success) return [];
  const permits: number[] = [];
  parsed.data.commands.forEach((command, index) => {
    const entry = getCommand(command.pathKey);
    if (entry && isWithheld(entry) && permit.has(entry.pathKey)) permits.push(index);
  });
  return permits;
}

/**
 * Why a command that deletes something whole is refused. One submit would run it past the stops of a delete
 * (guards/delete-with-copies.ts, guards/restore-input.ts) and past the typed name of its own card.
 */
function deletionProblem(input: AskFormInput, index: number): string | null {
  const { pathKey = '', values = {} } = input.commands[index] ?? {};
  const entry = getCommand(pathKey);
  if (!entry) return null;
  const command = { pathKey, ...splitValues(entry, values) };
  return deletesWhole({ entry, command })
    ? `command ${index + 1} (${pathKey}) deletes or destroys something, which a form does not do; if the user asked for it, call the tool itself, and the chat asks for the approval`
    : null;
}

/** Why a permitted command is refused for an option a form does not take. */
function withheldOptionProblem(input: AskFormInput, index: number): string | null {
  const command = input.commands[index];
  const withheld = PERMIT_WITHHELD_OPTIONS[command?.pathKey ?? ''] ?? {};
  const set = Object.keys(withheld).find((name) => {
    const value = command?.values?.[name];
    return value !== undefined && value !== '';
  });
  return set
    ? `command ${index + 1} (${command?.pathKey}) cannot set ${set} on a form, since ${withheld[set]}; leave it out, and give the user the line for a terminal if they asked for it`
    : null;
}

/**
 * Where a backup can go. The executor does not know the plan, so the hint names the tool that shows it: the Free plan has
 * no hosted storage, and a strategy for it would back up nothing (docs/en/limits-backups.md).
 */
const STORE_HINT =
  'The destination "hosted" is the Rediacc backup store, and whether the person has one depends on their plan (the Free plan does not have it): call backup_usage first. With a quota of 0 they need an own S3 or R2 store, registered in the portal; its id goes into target';

/**
 * Why a new backup strategy is refused for what it leaves out. The command saves one without a schedule
 * or a destination, and a deploy then skips it: no backup is made and nothing says so.
 */
function idleStrategyProblem(
  ctx: AiFormToolContext,
  input: AskFormInput,
  index: number
): string | null {
  const { pathKey, values = {} } = input.commands[index] ?? {};
  if (pathKey !== 'backup strategy set') return null;
  const known = ctx.config?.resources?.backupStrategies ?? {};
  if (String(values.strategy ?? '') in known) return null;
  const missing = ['cron', 'destination'].filter((name) => !values[name]);
  return missing.length > 0
    ? `command ${index + 1} (${pathKey}) needs ${missing.join(' and ')} for a new strategy: without it no backup is ever made. ${STORE_HINT}`
    : null;
}

const DEPLOY = 'backup schedule';
const CHANGES_STRATEGY: ReadonlySet<string> = new Set([
  'backup strategy set',
  'backup strategy bind',
  'backup strategy unbind',
]);

/**
 * Why a change of a backup strategy is refused without the deploy after it. These commands change only the
 * config: without `backup schedule` on the machine the timers there stay as they were, while the user is
 * told that the backup is scheduled.
 */
function undeployedProblem(input: AskFormInput, index: number): string | null {
  const { pathKey = '', values = {} } = input.commands[index] ?? {};
  if (!CHANGES_STRATEGY.has(pathKey)) return null;
  const deployed = input.commands.slice(index + 1).some(({ pathKey: later, values: v = {} }) => {
    const elsewhere = values.machine && v.machine && values.machine !== v.machine;
    return later === DEPLOY && !elsewhere;
  });
  if (deployed) return null;
  const where = values.machine ? ` for ${String(values.machine)}` : '';
  return `command ${index + 1} (${pathKey}) changes only the config: add "${DEPLOY}"${where} after it, or nothing changes on the machine`;
}

/** What one command of a form changes about the schedule of a machine. */
function changeSchedule(
  { bound, isOff }: { bound: Set<string>; isOff: Map<string, boolean> },
  machine: string,
  pathKey: string,
  values: Record<string, unknown>
): void {
  const name = String(values.strategy ?? '');
  const isSwitched = values.disable === true || values.enable === true;
  // With a destination the switch is that of the destination.
  if (pathKey === 'backup strategy set' && isSwitched && !values.destination) {
    isOff.set(name, values.disable === true);
  }
  // A removal goes through only with every binding of the strategy, on whichever machine.
  if (pathKey === 'backup strategy remove') bound.delete(name);
  if (values.machine !== machine) return;
  if (pathKey === 'backup strategy bind') bound.add(name);
  if (pathKey === 'backup strategy unbind') bound.delete(name);
}

/**
 * Why a deploy is refused that leaves a machine without a schedule: `backup schedule` takes the timers off then, and the form shows
 * only that a schedule is deployed. The bindings are those of the config with what the form changes before it.
 */
function lastScheduleProblem(
  ctx: AiFormToolContext,
  input: AskFormInput,
  index: number
): string | null {
  const { pathKey, values = {} } = input.commands[index] ?? {};
  const machine = String(values.machine ?? '');
  const record = ctx.config?.resources?.machines?.[machine];
  if (pathKey !== DEPLOY || !record || isOpsVmAddress(record.ip)) return null;
  const strategies = ctx.config?.resources?.backupStrategies ?? {};
  const isOn = (name: string) => strategies[name]?.enabled !== false;
  const schedule = { bound: new Set(record.backupStrategies), isOff: new Map<string, boolean>() };
  for (const { pathKey: before, values: given = {} } of input.commands.slice(0, index)) {
    changeSchedule(schedule, machine, before, given);
  }
  if ([...schedule.bound].some((name) => !(schedule.isOff.get(name) ?? !isOn(name)))) return null;
  return `command ${index + 1} (${DEPLOY}) stops every backup of ${machine}: no enabled strategy would be bound to it. That is for a person to decide, at a terminal: rdc backup schedule -m ${machine}. To back it up, bind a strategy first`;
}

const knownNames = ({ config }: AiFormToolContext): KnownNames => ({
  apps: formBlueprints.offered(),
  machines: new Set(Object.keys(config?.resources?.machines ?? {})),
  repositories: new Set(Object.keys(config?.resources?.repositories ?? {})),
});

/** Whether a field names the repository that its command makes: such a name can hit nothing that exists. */
const namesNewRepo = ({ createsGrand }: ContractCommand, field: string): boolean =>
  createsGrand !== undefined && field === (createsGrand.nameOption ?? createsGrand.namePositional);

/**
 * The targets of permitted commands that the person did not name: the model may be wrong about them, so
 * the form shows them empty and the person fills them in. The name of a new repository stays, for them to change.
 */
function unnamedTargets(
  ctx: AiFormToolContext,
  input: AskFormInput,
  permits: readonly number[]
): EmptiedField[] {
  return permits.flatMap((command) => {
    const { pathKey = '', values = {} } = input.commands[command] ?? {};
    const entry = getCommand(pathKey);
    if (!entry) return [];
    return Object.entries(values)
      .filter(([field]) => isTargetField(entry, field) && !namesNewRepo(entry, field))
      .filter(([, value]) => !isNamedIn(ctx.facts ?? NO_CONVERSATION_FACTS, String(value)))
      .map(([field]) => ({ command, field }));
  });
}

/** What the user had entered for these commands in a form that did not succeed, for every field the model left empty. */
function keptValues(
  ctx: AiFormToolContext,
  input: AskFormInput,
  permit: ReadonlySet<string>
): KeptValues[] {
  const before = [...(ctx.facts?.unfinished ?? [])];
  const kept = input.commands.flatMap(({ pathKey, values = {} }, command) => {
    const at = before.findIndex((one) => one.pathKey === pathKey);
    if (at === -1) return [];
    const [one] = before.splice(at, 1);
    const missing = Object.entries(one.values).filter(([field]) => values[field] === undefined);
    return missing.length > 0 ? [{ command, values: Object.fromEntries(missing) }] : [];
  });
  // A value that the card itself would refuse stays out, and all with it: the form shows either way.
  return contractProblems(ctx, withKept(input, kept), permit).length > 0 ? [] : kept;
}

/** The form with what the user had entered before. */
export const withKept = (input: AskFormInput, kept: readonly KeptValues[]): AskFormInput => ({
  ...input,
  commands: input.commands.map((command, index) => {
    const own = kept.find((one) => one.command === index);
    return own ? { ...command, values: { ...command.values, ...own.values } } : command;
  }),
});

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

/** What the contract says of a form, and of an install the packages built into rdc: its app, its questions, its answers. */
function contractProblems(
  ctx: AiFormToolContext,
  input: AskFormInput,
  permit: ReadonlySet<string>
): string[] {
  const { offered } = formBlueprints;
  const asksOf = formAsksOf;
  const isTooOld = ctx.knowsAsks !== true && layoutAsks(input, asksOf).asks !== undefined;
  return [
    ...askedProblems(
      installProblems(input, asksOf, offered()),
      formInputProblems(input, entryOfForm(input, entryOf, asksOf), [...CHAT_COMMANDS, ...permit])
    ),
    ...answerProblems(input, asksOf),
    ...(isTooOld ? [OLD_PAGE] : []),
  ];
}

/**
 * Every problem of an `ask_form` input (D2): the tool schema, the contract (`formInputProblems`),
 * the MCP exclusion (GR18), then per command the config names and the agent's policy. An empty list
 * is a form that may show. `permit` defaults to the production list; only a test passes another.
 */
export async function checkAskForm(
  ctx: AiFormToolContext,
  raw: unknown,
  permit: ReadonlySet<string> = FORM_PERMIT_LIST
): Promise<string[]> {
  const parsed = AskFormInputSchema.safeParse(raw);
  if (!parsed.success) {
    return parsed.error.issues.map((issue) =>
      issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message
    );
  }
  const input = parsed.data;
  // Every problem at once: a contract problem does not hide the config and policy problems of the same form.
  const problems = contractProblems(ctx, input, permit);
  for (let index = 0; index < input.commands.length; index++) {
    const own = [
      exclusionProblem(input, index, permit),
      deletionProblem(input, index),
      withheldOptionProblem(input, index),
      idleStrategyProblem(ctx, input, index),
      undeployedProblem(input, index),
      lastScheduleProblem(ctx, input, index),
    ];
    problems.push(...own.filter((problem) => problem !== null));
    problems.push(...(await sessionProblems(ctx, input, index)));
  }
  return problems;
}

/** Whether the model itself chose that everybody may reach an app. The submit of a person is not checked by this. */
const opensForEverybody = ({ commands }: AskFormInput): boolean =>
  commands.some(({ values }) => reachOfAnswer(String(values?.[REACH_FIELD] ?? '')) === 'public');

/**
 * The `ask_form` tool of one chat, checked against its session before any card shows. A shown form
 * that carries permit commands answers with their indices for the permit card.
 */
export function buildFormTool(
  ctx: AiFormToolContext,
  permit: ReadonlySet<string> = FORM_PERMIT_LIST
): ToolSet {
  return {
    [ASK_FORM_TOOL]: tool({
      description: ASK_FORM_DESCRIPTION,
      inputSchema: askFormSchemaFor(() => knownNames(ctx)),
      execute: async (input): Promise<AskFormResult> => {
        const problems = [
          ...(await checkAskForm(ctx, input, permit)),
          ...(opensForEverybody(input) ? [PUBLIC_IS_THEIRS] : []),
        ];
        if (problems.length > 0) return { status: 'refused', code: AI_FORM_REFUSED, problems };
        const kept = keptValues(ctx, input, permit);
        const permits = askFormPermits(input, permit);
        const emptied = unnamedTargets(ctx, input, permits);
        return {
          ...FORM_SHOWN,
          ...(permits.length > 0 ? { permit: permits } : {}),
          ...(emptied.length > 0 ? { emptied } : {}),
          ...(kept.length > 0 ? { kept } : {}),
        };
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
    ?.toolResults.some(
      (part) =>
        (part.toolName === ASK_FORM_TOOL || part.toolName === AI_CHANGE_LIST_TOOL) &&
        isFormShown(part.output)
    ) ?? false;
