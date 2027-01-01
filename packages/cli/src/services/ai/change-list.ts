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
import { AI_FORM_INTRO_MAX, type AskFormInput, AskFormInputSchema } from '@rediacc/shared/ai/form';
import { isPreviewRun } from '@rediacc/shared/auth';
import { getCommand } from '@rediacc/shared/cli-contract';
import { MASKED, maskParams } from '@rediacc/shared/cli-contract/mask';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { type ToolSet, tool } from 'ai';
import { z } from 'zod';
import { ACCOUNT_ASKS_PASSKEY } from '../../config/command-safety.js';
import { approvalCardOf, deletesWhole } from './approval-card.js';
import { type AiFormToolContext, checkAskForm, FORM_SHOWN } from './form-tool.js';
import { changesState } from './guards/ledger.js';
import { namedButUnused } from './guards/provenance.js';
import { domainNote, nameProblem } from './list-findings.js';
import { appOf, configAfter } from './planned-config.js';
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
  'For a request that needs two or more commands that change something: names all of them at once, in order, before the first one runs. They are checked together, shown to the user as what will happen, and run in order after the user presses Start. A step can name what an earlier one makes. To restart an app, name repo_down and then repo_up: repo_up alone restarts nothing. Leave out reads. A delete comes after the list, on a card of its own. For one single change call its tool, without a list. When the user only asks how something would be done, or which steps it takes, answer in words and call nothing.';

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

/** A step that changes something, as its command. `at` names it to the model. */
interface ListedStep {
  command: AiApprovalCommand;
  at: string;
  step: Step;
}

/** What a step carries beside its command: a list runs in its own way, and has asked its question already. */
const NOT_OF_THE_COMMAND: ReadonlySet<string> = new Set(['background', 'more_changes']);

/** The input with its fields as the tool spells them: `artifact_ref` for `artifact-ref` is no reason to send a list back. */
function spelledAs(properties: unknown, input: Record<string, unknown>): Record<string, unknown> {
  const plain = (field: string) => field.replaceAll('-', '_');
  const own = new Map(Object.keys(properties ?? {}).map((field) => [plain(field), field]));
  const kept = Object.entries(input).filter(([field]) => !NOT_OF_THE_COMMAND.has(field));
  return Object.fromEntries(kept.map(([field, value]) => [own.get(plain(field)) ?? field, value]));
}

/** One step as a command, `null` for one that changes nothing, or why it is none of a list. */
function commandOfStep({ tool: name, input }: Step): AiApprovalCommand | null | { reason: string } {
  const spec = listProxyTools().find((entry) => entry.name === name);
  const entry = spec && getCommand(spec.command);
  if (!spec || !entry) return { reason: 'there is no such tool; name one of the command tools' };
  // A list runs its commands itself, one after the other.
  const checked = checkedCommandOf(spec, spelledAs(spec.inputSchema.properties, input));
  if ('reason' in checked) return checked;
  const { command } = checked;
  if (!changesState({ entry }) || isPreviewRun(entry, command.params)) return null;
  return command;
}

const ON_ITS_OWN =
  'its approval asks for more than one press; leave it out, and call the tool itself, the chat asks for it on a card of its own';

/** Whether the approval of a command asks for more than a press: such a one has its own card and no place in a list. */
export function hasOwnCard(config: RdcConfig, command: AiApprovalCommand): boolean {
  const entry = getCommand(command.pathKey);
  if (!entry) return false;
  if (ACCOUNT_ASKS_PASSKEY.has(command.pathKey) || deletesWhole({ entry, command })) return true;
  const app = appOf(config, command.positionals.ref ?? command.params.ref);
  const target = app
    ? {
        repo: {
          name: app.key,
          state: app.record.grandGuid ? ('fork' as const) : ('grand' as const),
        },
      }
    : {};
  const card = approvalCardOf({
    ...{ entry, command, config, userTexts: [] },
    target: { isOpsVm: false, ...target },
  });
  return card.typedName !== undefined;
}

const POLICY = / is refused by policy: (.*)$/s;

/**
 * The checks of a form on step `index`, among all steps of its list, since some rules look at what comes before or after:
 * what the model has to write better, and what a rule forbids.
 */
async function formProblems(ctx: AiFormToolContext, form: AskFormInput, index: number) {
  const own = (await checkAskForm(ctx, form)).filter((one) => stepOf(one) === index);
  const reasons = own.map((one) => ({ one, reason: POLICY.exec(one)?.[1] }));
  return {
    fix: reasons
      .filter(({ reason }) => reason === undefined)
      .map(({ one }) => OF_COMMAND.exec(one)?.[2] ?? one),
    blocked: reasons.flatMap(({ reason }): Blocked[] =>
      reason === undefined ? [] : [{ command: index, kind: 'policy', text: reason.slice(0, 600) }]
    ),
  };
}

/** A problem of one command, as the check of a form words it. */
const OF_COMMAND = /^command (\d+) \([^)]*\):?\s*(.*)$/s;

/** The step a problem is about; one of the whole form belongs to the first. */
const stepOf = (problem: string): number => Number(OF_COMMAND.exec(problem)?.[1] ?? 1) - 1;

/** A form has a title; that of a list is the page's own. */
const LIST_TITLE = 'changes';

/** The form that carries these commands. */
const formOf = (commands: readonly AiApprovalCommand[]): AskFormInput => ({
  kind: 'changes',
  title: LIST_TITLE,
  commands: commands.map(({ pathKey, params, positionals }) => ({
    pathKey,
    values: { ...positionals, ...params } as NonNullable<
      AskFormInput['commands'][number]['values']
    >,
  })),
});

/** Checks commands in order, each on the config as the ones before it would leave it. */
export async function checkCommands(
  ctx: AiFormToolContext,
  commands: readonly AiApprovalCommand[]
): Promise<{ fix: { command: number; text: string }[]; list: AiChangeList }> {
  const list: AiChangeList = { blocked: [], notes: [] };
  const fix: { command: number; text: string }[] = [];
  const form = formOf(commands);
  let { config } = ctx;
  for (const [index, command] of commands.entries()) {
    const now = { ...ctx, config };
    const said = await formProblems(now, form, index);
    const own = hasOwnCard(config, command) ? [ON_ITS_OWN] : [];
    fix.push(...[...said.fix, ...own].map((text) => ({ command: index, text })));
    const name = nameProblem(now.config, command, index);
    list.blocked.push(...said.blocked, ...(name ? [name] : []));
    list.notes.push(...domainNote(now.config, command, index));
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

/** A step as the model wrote it, without a value that the command line of the step masks too. */
function shownStep({ step: { tool: name, input }, command }: ListedStep): string {
  const entry = getCommand(command.pathKey);
  const own = { ...command.params, ...command.positionals };
  const masked = maskParams(entry, own);
  const hidden = Object.entries(own).flatMap(([key, value]) =>
    masked[key] === MASKED ? [String(value)] : []
  );
  return `${name} ${JSON.stringify(maskParams(entry, input, hidden))}`;
}

/**
 * What the check found, as the introduction of the form. The page has its own words for it; these are for the model, which
 * reads the form again when the person answers something else than Start.
 */
function saidOf(
  { blocked, notes, unused = [] }: AiChangeList,
  later: readonly ListedStep[]
): Pick<AskFormInput, 'intro'> {
  const at = (command: number, text: string) => `step ${command + 1}: ${text}`;
  const said = [
    ...blocked.map((one) => at(one.command, blockedText(one))),
    ...notes.map(({ command, machine }) => at(command, `${machine} has no domain, so no address`)),
    ...unused.map((name) => `${name} was named, and no step is about it`),
  ].join('; ');
  const lead = blocked.length > 0 ? 'Cannot start, the user was told why' : 'The user was told';
  const after = later.map(shownStep).join(', then ');
  const intro = [
    ...(said ? [`${lead}: ${said}.`] : []),
    ...(after
      ? [`Not part of this list, to be called itself once the list has run: ${after}.`]
      : []),
  ].join(' ');
  return intro ? { intro: intro.slice(0, AI_FORM_INTRO_MAX) } : {};
}

/** Whether `output` is the answer of a list that is shown. */
export function shownListOf(output: unknown): ShownList | null {
  const shown = output as Partial<ShownList> | null;
  return shown?.status === FORM_SHOWN.status && shown.form && shown.list
    ? { status: shown.status, form: shown.form, list: shown.list }
    : null;
}

/** The apps the person named and that no step is about, for the page: a model that was asked about it wrote the same again. */
function unusedOf({ facts, config }: AiFormToolContext, steps: readonly Step[]) {
  if (!facts) return {};
  const used = steps.flatMap(({ input }) =>
    Object.values(input).filter((value) => typeof value === 'string')
  );
  const unused = namedButUnused(facts, config ?? {}, used).slice(0, 5);
  return unused.length > 0 ? { unused } : {};
}

/** The steps before the first one that has a card of its own, and what follows, which the chat asks for afterwards. */
function untilOwnCard<T extends { command: AiApprovalCommand }>(config: RdcConfig, steps: T[]) {
  const configs = configsOf(
    config,
    steps.map(({ command }) => command)
  );
  // Each is judged as the steps before it leave the config: a later one can be about an app that an earlier one makes.
  const at = steps.findIndex(({ command }, index) => hasOwnCard(configs[index] ?? config, command));
  return at < 0 ? { now: steps, later: [] } : { now: steps.slice(0, at), later: steps.slice(at) };
}

/** Every step of a list as the model wrote it, or what it has to change. */
export async function checkChangeList(
  ctx: AiFormToolContext,
  { steps }: z.infer<typeof ChangeListInputSchema>
): Promise<CheckedList> {
  const problems: string[] = [];
  const commands: ListedStep[] = [];
  steps.forEach((step, index) => {
    const at = `step ${index + 1} (${step.tool})`;
    const command = commandOfStep(step);
    if (command === null) return;
    if ('reason' in command) problems.push(`${at}: ${command.reason}`);
    else commands.push({ command, at, step });
  });
  if (problems.length > 0) return { problems };
  // One step alone is taken: a model that was sent here with a single change would find no other way on.
  if (commands.length === 0) return { problems: ['no step of the list changes anything'] };
  const { now, later } = untilOwnCard(ctx.config ?? {}, commands);
  if (now.length === 0) return { problems: [`${commands[0]?.at}: ${ON_ITS_OWN}`] };
  const own = now.map(({ command }) => command);
  const { fix, list } = await checkCommands(ctx, own);
  if (fix.length > 0) {
    return { problems: fix.map(({ command, text }) => `${now[command]?.at}: ${text}`) };
  }
  const found = { ...list, ...unusedOf(ctx, steps) };
  const form = { ...formOf(own), ...saidOf(found, later) };
  return { form: AskFormInputSchema.parse(form), list: found };
}

/** What holds the changes of a turn back until its list is shown (list-first.ts). */
interface ListNet {
  lost: (steps: readonly Step[]) => string[];
  shown: () => void;
}

const lostProblem = (name: string): string =>
  `${name} was called before this list and is not on it. Put it at its place; if the request does not need it, send the same list again.`;

/** The `change_list` tool of one chat; its shown list ends the turn as a form does. */
export function buildChangeListTool(ctx: AiFormToolContext, net?: ListNet): ToolSet {
  return {
    [CHANGE_LIST_TOOL]: tool({
      description: CHANGE_LIST_DESCRIPTION,
      inputSchema: ChangeListInputSchema,
      execute: async (input) => {
        const checked = await checkChangeList(ctx, input);
        // Asked alone, once the rest is right: among other corrections a small model passes over it.
        const lost = () => (net?.lost(input.steps) ?? []).map(lostProblem);
        const problems = 'problems' in checked ? checked.problems : lost();
        if ('problems' in checked || problems.length > 0) {
          const reason = `Nothing was shown. Correct this and call ${CHANGE_LIST_TOOL} again.`;
          return { status: 'refused' as const, code: AI_LIST_REFUSED, reason, problems };
        }
        net?.shown();
        return { ...FORM_SHOWN, ...checked } satisfies ShownList;
      },
    }),
  };
}
