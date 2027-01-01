/**
 * The Start of a list of changes (ai/change-list.ts): what starts is what was checked, to the last value, and it is
 * checked again before the first command runs. One that cannot run holds all of them.
 */
import type { AskFormInput } from '@rediacc/shared/ai/form';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { blockedText, checkCommands, commandsOfList, configsOf } from '../ai/change-list.js';
import { type AiFormToolContext, checkAskForm } from '../ai/form-tool.js';
import { isEmpty } from './ai-form-heard.js';
import { commandToRun } from './form-install.js';
import { type PlannedCommand, settledAs } from './form-plan.js';

export const isList = ({ kind }: AskFormInput): boolean => kind === 'changes';

/** Whether a submitted command carries exactly these values, an empty one counting as none. */
export function hasValues(
  { params, positionals }: Omit<AiApprovalCommand, 'pathKey'>,
  values: Record<string, unknown>
): boolean {
  const given = (bag: Record<string, unknown>) =>
    Object.entries(bag)
      .filter(([, value]) => !isEmpty(value))
      .sort(([a], [b]) => Number(a > b) - Number(a < b));
  return JSON.stringify(given({ ...params, ...positionals })) === JSON.stringify(given(values));
}

/** Why a form cannot be put to the person any more; a list is checked step by step, as when it was made. */
export async function problemsOf(ctx: AiFormToolContext, form: AskFormInput): Promise<string[]> {
  if (!isList(form)) return await checkAskForm(ctx, form);
  const { fix, list } = await checkCommands(ctx, commandsOfList(form));
  return [...fix.map(({ text }) => text), ...list.blocked.map(blockedText)];
}

/** What the page and the model read of a list that could not be started: nothing of it ran. */
const LIST_HELD = 'not run, since another step of the list cannot run';

/** What the submit lends its list. */
interface ListHost {
  /** The config of now. */
  config: RdcConfig;
  /** Approves one command of the submit, its class judged on `judgedOn`. */
  plan: (index: number, judgedOn: RdcConfig | undefined) => Promise<PlannedCommand>;
  /** Takes back the approval of a command that does not run after all. */
  withdraw: (command: AiApprovalCommand) => void;
  redact: (why: string) => string;
}

/** Every command of a list, checked again, each on the config of now as the ones before it would leave it. */
export async function planList(
  ctx: AiFormToolContext,
  submitted: readonly AiApprovalCommand[],
  host: ListHost
): Promise<PlannedCommand[]> {
  const commands = submitted.map(({ pathKey, params, positionals }) => ({
    ...{ pathKey, params, positionals },
  }));
  const { fix, list } = await checkCommands(ctx, commands);
  const whyOf = (index: number): string[] => [
    ...fix.filter(({ command }) => command === index).map(({ text }) => text),
    ...list.blocked.filter(({ command }) => command === index).map(blockedText),
  ];
  const isHeld = fix.length > 0 || list.blocked.length > 0;
  if (isHeld) {
    return commands.map((command, index) => {
      const why = whyOf(index).join('; ') || LIST_HELD;
      return settledAs('refused', host.redact(why), commandToRun(command));
    });
  }
  const configs = configsOf(ctx.config ?? host.config, commands);
  const plan: PlannedCommand[] = [];
  for (const index of commands.keys()) plan.push(await host.plan(index, configs[index]));
  // A refusal of the approval itself, such as a missing passkey, holds the whole list as well.
  if (plan.every(({ settled }) => settled === undefined)) return plan;
  return plan.map((one) => {
    if (one.settled || !one.masked) return one;
    host.withdraw(one.masked);
    return settledAs('refused', LIST_HELD, one.masked);
  });
}
