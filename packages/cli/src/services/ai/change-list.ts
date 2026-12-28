/**
 * The `change_list` tool: every changing command of a request in one call, checked together before the first one runs.
 *
 * Each step goes through the checks of a form (form-tool.ts), on the config as the steps before it would leave it
 * (planned-config.ts). What the model has to write better goes back to the model, and the person sees nothing of it. What
 * stands in the way, a rule or a name in use, is told to the person at its step, and nothing can be started. A clean list
 * is a form of the kind `changes`: from here on it takes the road of every form, token, submit, a check of its own and one
 * approval for each command.
 */
import { AI_CHANGE_LIST_TOOL, type AiChangeList } from '@rediacc/shared/ai/change-list';
import { type AskFormInput, AskFormInputSchema } from '@rediacc/shared/ai/form';
import { isPreviewRun } from '@rediacc/shared/auth';
import { getCommand } from '@rediacc/shared/cli-contract';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import { machineOfPlacement, type RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { omitKey } from '@rediacc/shared/utils/omit-key';
import { type ToolSet, tool } from 'ai';
import { z } from 'zod';
import { ACCOUNT_ASKS_PASSKEY } from '../../config/command-safety.js';
import { approvalCardOf } from './approval-card.js';
import { type AiFormToolContext, checkAskForm, FORM_SHOWN } from './form-tool.js';
import { changesState } from './guards/ledger.js';
import { appOf, configAfter, forkNameOf } from './planned-config.js';
import { checkedCommandOf } from './tools/request.js';

export const CHANGE_LIST_TOOL = AI_CHANGE_LIST_TOOL;

/** The code of a list the executor sent back to the model. */
export const AI_LIST_REFUSED = 'AI_LIST_REFUSED';

const STEPS_MAX = 6;

export const ChangeListInputSchema = z.strictObject({
  steps: z
    .array(
      z.strictObject({
        tool: z.string().min(1).max(100).describe('The command tool, such as repo_fork'),
        input: z
          .record(z.string(), z.unknown())
          .describe('The input of that tool, with the same fields as a call of it'),
      })
    )
    .min(1)
    .max(STEPS_MAX)
    .describe('Every command that changes something, in the order they run'),
});

export const CHANGE_LIST_DESCRIPTION =
  'For a request that needs two or more commands that change something: names all of them at once, in order, before the first one runs. They are checked together, shown to the user as what will happen, and run in order after the user presses Start. A step can name what an earlier one makes. Leave out reads, and a delete, which is asked for on its own. For one single change call its tool, without a list.';

type Blocked = AiChangeList['blocked'][number];

/** What the check of a list answers: a list that can be shown, or what the model has to change. */
export type CheckedList = { form: AskFormInput; list: AiChangeList } | { problems: string[] };

/** What a list is shown by: the marker of a shown form, the form itself and what the check found. */
export interface ShownList {
  status: typeof FORM_SHOWN.status;
  form: AskFormInput;
  list: AiChangeList;
}

type Step = z.infer<typeof ChangeListInputSchema>['steps'][number];

/** One step as a command, `null` for one that changes nothing, or why it is none of a list. */
function commandOfStep({ tool: name, input }: Step): AiApprovalCommand | null | { reason: string } {
  const spec = listProxyTools().find((entry) => entry.name === name);
  const entry = spec && getCommand(spec.command);
  if (!spec || !entry) return { reason: 'there is no such tool; name one of the command tools' };
  // A list runs its commands itself, one after the other.
  const checked = checkedCommandOf(spec, omitKey(input, 'background'));
  if ('reason' in checked) return checked;
  const { command } = checked;
  if (!changesState({ entry }) || isPreviewRun(entry, command.params)) return null;
  return command;
}

const ON_ITS_OWN =
  'its approval asks for more than one press; leave it out, and call the tool itself, the chat asks for it on a card of its own';

/** Why a command has no place in a list although its input is right: its own card asks for more than a press. */
function ownCardProblem(ctx: AiFormToolContext, command: AiApprovalCommand): string | null {
  const entry = getCommand(command.pathKey);
  if (!entry) return null;
  if (ACCOUNT_ASKS_PASSKEY.has(command.pathKey)) return ON_ITS_OWN;
  const app = appOf(ctx.config, command.positionals.ref ?? command.params.ref);
  const target = app
    ? {
        repo: {
          name: app.key,
          state: app.record.grandGuid ? ('fork' as const) : ('grand' as const),
        },
      }
    : {};
  const card = approvalCardOf({
    ...{ entry, command, config: ctx.config, userTexts: [] },
    target: { isOpsVm: false, ...target },
  });
  return card.typedName === undefined ? null : ON_ITS_OWN;
}

const POLICY = / is refused by policy: (.*)$/s;

const homeOf = ({ resources }: RdcConfig, app: ReturnType<typeof appOf>): string | undefined =>
  (app && machineOfPlacement(app.record.placement, resources?.datastores ?? {}).machine) ??
  undefined;

const taken = (command: number, name: string, machine: string | undefined): Blocked => ({
  ...{ command, kind: 'taken' as const, name },
  ...(machine === undefined ? {} : { machine }),
});

/** A fork whose name is in use, or one for the machine where its app is already. */
function forkProblem(config: RdcConfig, command: AiApprovalCommand, index: number): Blocked | null {
  const { ref } = command.positionals;
  const { to } = command.params;
  const source = appOf(config, ref);
  if (typeof to === 'string' && source && homeOf(config, source) === to) {
    return { command: index, kind: 'here', name: String(ref), machine: to };
  }
  const made = forkNameOf(command);
  const other = made && appOf(config, `${made.family}:${made.tag}`);
  return other ? taken(index, `${made.family}:${made.tag}`, homeOf(config, other)) : null;
}

/** A name that the step would make and that is in use, or a machine where the app is already. */
function nameProblem(
  { config }: AiFormToolContext,
  command: AiApprovalCommand,
  index: number
): Blocked | null {
  if (command.pathKey === 'repo fork') return forkProblem(config, command, index);
  const { name } = command.positionals;
  if (typeof name !== 'string') return null;
  if (command.pathKey === 'repo create') {
    const other = appOf(config, name);
    return other ? taken(index, name, homeOf(config, other)) : null;
  }
  const makesMachine = command.pathKey === 'machine add' || command.pathKey === 'machine provision';
  const isKnown = Object.hasOwn(config.resources?.machines ?? {}, name);
  return makesMachine && isKnown ? taken(index, name, undefined) : null;
}

/** The machine on which a step starts an app, where that has no domain: the app gets no address there. */
function domainNote(
  { config }: AiFormToolContext,
  { pathKey, params, positionals }: AiApprovalCommand,
  command: number
): AiChangeList['notes'] {
  const starts = pathKey === 'repo up' || (pathKey === 'repo fork' && params.up === true);
  if (!starts) return [];
  const machine =
    typeof params.to === 'string' ? params.to : homeOf(config, appOf(config, positionals.ref));
  if (!machine) return [];
  const known = config.resources?.machines?.[machine];
  return known && !known.infra?.baseDomain ? [{ command, kind: 'no-domain', machine }] : [];
}

/** The checks of a form on one command alone: what the model has to write better, and what a rule forbids. */
async function formProblems(ctx: AiFormToolContext, command: AiApprovalCommand, index: number) {
  const values = { ...command.positionals, ...command.params };
  const said = await checkAskForm(ctx, {
    title: LIST_TITLE,
    commands: [{ pathKey: command.pathKey, values }],
  });
  const fix: string[] = [];
  const blocked: Blocked[] = [];
  for (const one of said) {
    const reason = POLICY.exec(one)?.[1];
    if (reason === undefined) fix.push(one.replace(/^command 1 \([^)]*\):?\s*/, ''));
    else blocked.push({ command: index, kind: 'policy', text: reason.slice(0, 600) });
  }
  return { fix, blocked };
}

/** A form has a title; that of a list is the page's own. */
const LIST_TITLE = 'changes';

/** Checks commands in order, each on the config as the ones before it would leave it. */
export async function checkCommands(
  ctx: AiFormToolContext,
  commands: readonly AiApprovalCommand[]
): Promise<{ fix: { command: number; text: string }[]; list: AiChangeList }> {
  const list: AiChangeList = { blocked: [], notes: [] };
  const fix: { command: number; text: string }[] = [];
  let { config } = ctx;
  for (const [index, command] of commands.entries()) {
    const now = { ...ctx, config };
    const said = await formProblems(now, command, index);
    const own = ownCardProblem(now, command);
    fix.push(...[...said.fix, ...(own ? [own] : [])].map((text) => ({ command: index, text })));
    const name = nameProblem(now, command, index);
    list.blocked.push(...said.blocked, ...(name ? [name] : []));
    list.notes.push(...domainNote(now, command, index));
    config = configAfter(config, command, index);
  }
  return { fix, list };
}

/** Why a step cannot run, for the model and the record; the page has words of its own. */
export function blockedText({ kind, name, machine, text }: Blocked): string {
  if (kind === 'policy') return `refused by policy: ${text ?? ''}`;
  const place = machine === undefined ? '' : ` on ${machine}`;
  return kind === 'taken' ? `the name ${name} is in use${place}` : `${name} is${place} already`;
}

/** The commands of a list as they were asked. */
export const commandsOfList = ({ commands }: AskFormInput): AiApprovalCommand[] =>
  commands.map(({ pathKey, values = {} }) => {
    const names = new Set(getCommand(pathKey)?.positionals.map(({ name }) => name));
    const pick = (isPositional: boolean) =>
      Object.fromEntries(
        Object.entries(values).filter(([name]) => names.has(name) === isPositional)
      );
    return { pathKey, params: pick(false), positionals: pick(true) };
  });

/** The config that each command of a list is judged on: the one of now, as the commands before it would leave it. */
export function configsOf(config: RdcConfig, commands: readonly AiApprovalCommand[]): RdcConfig[] {
  const out: RdcConfig[] = [];
  let now = config;
  commands.forEach((command, index) => {
    out.push(now);
    now = configAfter(now, command, index);
  });
  return out;
}

/** Whether `output` is the answer of a list that is shown. */
export function shownListOf(output: unknown): ShownList | null {
  const shown = output as Partial<ShownList> | null;
  return shown?.status === FORM_SHOWN.status && shown.form && shown.list
    ? { status: shown.status, form: shown.form, list: shown.list }
    : null;
}

/** Every step of a list as the model wrote it, or what it has to change. */
export async function checkChangeList(
  ctx: AiFormToolContext,
  { steps }: z.infer<typeof ChangeListInputSchema>
): Promise<CheckedList> {
  const problems: string[] = [];
  const commands: { command: AiApprovalCommand; at: string }[] = [];
  steps.forEach((step, index) => {
    const at = `step ${index + 1} (${step.tool})`;
    const command = commandOfStep(step);
    if (command === null) return;
    if ('reason' in command) problems.push(`${at}: ${command.reason}`);
    else commands.push({ command, at });
  });
  if (problems.length > 0) return { problems };
  if (commands.length < 2) {
    return { problems: ['a list has two or more changes; call the tool of a single one itself'] };
  }
  const { fix, list } = await checkCommands(
    ctx,
    commands.map(({ command }) => command)
  );
  if (fix.length > 0) {
    return { problems: fix.map(({ command, text }) => `${commands[command]?.at}: ${text}`) };
  }
  const form = AskFormInputSchema.parse({
    kind: 'changes',
    title: LIST_TITLE,
    commands: commands.map(({ command: { pathKey, params, positionals } }) => ({
      pathKey,
      values: { ...positionals, ...params },
    })),
  });
  return { form, list };
}

/** The `change_list` tool of one chat; its shown list ends the turn as a form does. */
export function buildChangeListTool(ctx: AiFormToolContext): ToolSet {
  return {
    [CHANGE_LIST_TOOL]: tool({
      description: CHANGE_LIST_DESCRIPTION,
      inputSchema: ChangeListInputSchema,
      execute: async (input) => {
        const checked = await checkChangeList(ctx, input);
        if ('problems' in checked) {
          return { status: 'refused' as const, code: AI_LIST_REFUSED, ...checked };
        }
        return { ...FORM_SHOWN, ...checked } satisfies ShownList;
      },
    }),
  };
}
