/**
 * The check of a list that no assistant made: lines that a person typed or pasted, or the steps of a recipe. It asks what
 * the server asks of each line when it runs (serve/server.ts), on the config as the lines before it would leave it, and
 * adds what the config says of the names. It approves nothing and keeps nothing: each line is judged again when it runs,
 * and asks the person whatever it asks when it is typed alone. So the rules for a model's list (change-list.ts), such as
 * no delete, are none of this one.
 */
import type { AiChangeList, AiListCheck } from '@rediacc/shared/ai/change-list';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { CommandRejected, prepareCommand } from '../serve/command-dispatch.js';
import { authorize, PolicyDenied, resolveExecutorTarget } from '../serve/policy.js';
import type { SessionPrincipal } from '../serve/sessions.js';
import { unknownRefProblem } from './config-refs.js';
import { domainNote, nameProblem } from './list-findings.js';
import { configAfter } from './planned-config.js';
import { callTargetRef, targetFrom } from './tools/request.js';

interface TypedListContext {
  principal: SessionPrincipal;
  config: RdcConfig;
  authorize?: typeof authorize;
}

/** The command of a line, or why it is none that runs here. */
function entryOf({ pathKey, params, positionals }: AiApprovalCommand): ContractCommand | string {
  try {
    // The person confirms each line before it runs, so a missing confirmation is no fault of the line.
    return prepareCommand(pathKey, params, positionals, undefined, true).entry;
  } catch (error) {
    if (!(error instanceof CommandRejected)) throw error;
    return error.message;
  }
}

/** Why a rule forbids this person the command, or undefined. */
async function policyReason(
  { principal, config, authorize: judge = authorize }: TypedListContext,
  entry: ContractCommand,
  { params, positionals }: AiApprovalCommand
): Promise<string | undefined> {
  const machineName = targetFrom(entry.machineOption, entry.machinePositional, params, positionals);
  const ref = callTargetRef(entry, { params, positionals }, machineName);
  const target = await resolveExecutorTarget(entry, ref, config);
  try {
    judge({ principal, commandPath: entry.pathKey, params, config, machineName, target });
    return undefined;
  } catch (error) {
    if (!(error instanceof PolicyDenied)) throw error;
    // A question the rules want asked is asked when the line runs.
    return error.decision.verdict === 'needs_confirmation' ? undefined : error.decision.reason;
  }
}

/** What is wrong with each line, what stands in its way, and what is worth to know; nothing runs. */
export async function checkTypedList(
  ctx: TypedListContext,
  commands: readonly AiApprovalCommand[]
): Promise<AiListCheck> {
  const problems: AiListCheck['problems'] = [];
  const list: AiChangeList = { blocked: [], notes: [] };
  let { config } = ctx;
  for (const [command, one] of commands.entries()) {
    const entry = entryOf(one);
    const wrong =
      typeof entry === 'string'
        ? entry
        : unknownRefProblem(entry, one.params, one.positionals, config);
    if (typeof entry === 'string' || wrong) {
      problems.push({ command, text: String(wrong) });
      continue;
    }
    const why = await policyReason({ ...ctx, config }, entry, one);
    if (why !== undefined) list.blocked.push({ command, kind: 'policy', text: why.slice(0, 600) });
    const name = nameProblem(config, one, command);
    if (name) list.blocked.push(name);
    list.notes.push(...domainNote(config, one, command));
    // Also behind a line that is stopped: it says so itself, and the lines about what it makes are not wrong for that.
    config = configAfter(config, one, command);
  }
  return { problems, list };
}
