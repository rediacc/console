/**
 * The model's `suggest` tool (operator order 2026-11-30): next commands offered as actions.
 *
 * The model names the registry tool and the input it would call it with, the shape it already
 * knows from the tool list, and may add a short button label. Each suggestion is checked the way a
 * call of that tool would be checked before it runs (tools.ts `checkedCommandOf`: the contract,
 * the declared fields, `prepareCommand`), so an unknown command or an argument the contract
 * refuses never becomes a button. Policy is not asked here: a click asks the assistant to run the
 * command, and that run meets `decide()` and the chat's autonomy gate like any other call.
 *
 * The valid suggestions stream as one `suggest` event carrying the exact command and its CLI line;
 * the model reads back how many were shown and why any was not, so it can say it in words instead.
 */

import {
  AI_SUGGESTION_LABEL_MAX,
  AI_SUGGESTIONS_MAX,
  type AiSuggestion,
  AiSuggestionSchema,
  cliLineOf,
} from '@rediacc/shared/ai/suggestion';
import { getCommand } from '@rediacc/shared/cli-contract';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { z } from 'zod';
import { CommandRejected, prepareCommand } from '../serve/command-dispatch.js';
import { deletesWhole } from './approval-card.js';
import { shownRepositories } from './config-answer.js';
import { restoreInputStop } from './guards/restore-input.js';
import { checkedCommandOf, targetFrom } from './tools.js';
import { WorkingMachines } from './working-machines.js';

export const SuggestInputSchema = z.strictObject({
  suggestions: z
    .array(
      z.strictObject({
        tool: z.string().min(1).max(200),
        input: z.record(z.string(), z.unknown()).optional(),
        label: z.string().min(1).max(AI_SUGGESTION_LABEL_MAX).optional(),
      })
    )
    .min(1)
    .max(AI_SUGGESTIONS_MAX),
});

type SuggestInput = z.infer<typeof SuggestInputSchema>;

export type { SuggestInput };

export const SUGGEST_DESCRIPTION =
  'Offers next commands as Run and "Open in console" actions: each names a tool, its exact input and a short label such as "Start mail:testa". Runs nothing. Not for what the user just ordered: call that tool itself, and the chat asks for the approval it needs.';

/** One suggestion that was not shown, and why. */
export interface RejectedSuggestion {
  tool: string;
  reason: string;
}

/** Why the deletion of a copy is no button. */
export const DELETION_IS_NO_BUTTON =
  'A deletion is no button. If the user asked for it, call that tool now: the chat asks for the approval it needs. If not, say it in words.';

/** Why the deletion of an original, or of a machine and the like, is no button. */
export const LOSS_IS_NO_BUTTON =
  'This deletes or destroys something that is not a copy, so it is no button. If the user asked for it, confirm it with ask_user; if not, leave it out.';

/**
 * Why a command that deletes something whole is not offered, or null for any other. A person clicks a button
 * more lightly than they answer a question, and a model asked for a deletion offered one and stopped there.
 */
function deletionProblem(command: AiApprovalCommand): string | null {
  const entry = getCommand(command.pathKey);
  if (!entry || !deletesWhole({ entry, command })) return null;
  const { params, positionals } = command;
  const repo = targetFrom(entry.repoOption, entry.repoPositional, params, positionals);
  return repo?.includes(':') ? DELETION_IS_NO_BUTTON : LOSS_IS_NO_BUTTON;
}

/** Why a restore could not run as offered, with the input that can; a click on it would only be refused. */
function restoreProblem(command: AiApprovalCommand, config: RdcConfig | undefined): string | null {
  const entry = getCommand(command.pathKey);
  if (!entry || !config) return null;
  return restoreInputStop({ entry, command, config })?.reason ?? null;
}

/**
 * One suggestion as it may be shown, or why it may not. Given the session config, a machine or
 * repository it does not hold is refused too, so no button names one (tools.ts `checkedCommandOf`).
 */
function checkOne(
  suggestion: SuggestInput['suggestions'][number],
  config: RdcConfig | undefined
): AiSuggestion | string {
  const spec = listProxyTools().find((entry) => entry.name === suggestion.tool);
  if (!spec) return `There is no ${suggestion.tool} tool.`;
  const checked = checkedCommandOf(spec, suggestion.input ?? {}, config);
  if ('reason' in checked) return checked.reason;
  const problem = deletionProblem(checked.command) ?? restoreProblem(checked.command, config);
  if (problem) return problem;
  const parsed = AiSuggestionSchema.safeParse({
    ...checked.command,
    commandLine: cliLineOf(checked.command),
    ...(suggestion.label ? { label: suggestion.label } : {}),
  });
  return parsed.success ? parsed.data : 'An argument value is not a plain value.';
}

/** The suggestions of one call that may be shown, and the ones that may not. */
export function checkSuggestions(
  input: SuggestInput,
  config?: RdcConfig
): {
  valid: AiSuggestion[];
  rejected: RejectedSuggestion[];
} {
  const valid: AiSuggestion[] = [];
  const rejected: RejectedSuggestion[] = [];
  for (const suggestion of input.suggestions) {
    const checked = checkOne(suggestion, config);
    if (typeof checked === 'string') rejected.push({ tool: suggestion.tool, reason: checked });
    else valid.push(checked);
  }
  return { valid, rejected };
}

/** Why a valid suggestion past the reply's cap is not shown. */
export const SUGGESTIONS_FULL_REASON = `This reply already offers ${AI_SUGGESTIONS_MAX} next steps, the most one reply shows; name any other in words.`;

/** What one `suggest` call shows, and what it does not with the reason. */
export interface AdmittedSuggestions {
  shown: AiSuggestion[];
  rejected: RejectedSuggestion[];
}

/**
 * The next steps one turn has shown (review finding 425b59d0.1). A reply shows at most
 * {@link AI_SUGGESTIONS_MAX}, across all of its `suggest` calls; a valid suggestion past that is
 * answered to the model as not shown, with {@link SUGGESTIONS_FULL_REASON}, and never streams.
 * The tool's answer and its event both read the same admission by tool call id, so the model is
 * told exactly what the page shows and nothing is cut unseen.
 */
export class SuggestionBudget {
  private shown = 0;
  private readonly calls = new Map<string, AdmittedSuggestions>();

  /**
   * `configNow`: the config the suggested commands would run against, read anew for each call, since a command of this turn
   * can have made what the next one names; without one the contract alone is checked.
   */
  constructor(
    private readonly configNow: () => RdcConfig | undefined = () => undefined,
    /** Which machines did their work in this turn. */
    readonly machines: WorkingMachines = new WorkingMachines()
  ) {}

  /** The original repositories of the config, which a question card never puts first for a loss (ui-tools.ts). */
  get originals(): ReadonlySet<string> {
    const config = this.configNow();
    const repos = config ? shownRepositories(config) : [];
    return new Set(repos.filter((r) => r.kind === 'original').map((r) => r.name));
  }

  admit(toolCallId: string, input: SuggestInput): AdmittedSuggestions {
    const known = this.calls.get(toolCallId);
    if (known) return known;
    const admitted: AdmittedSuggestions = { shown: [], rejected: [] };
    const config = this.configNow();
    for (const suggestion of input.suggestions) {
      const allowed = checkOne(suggestion, config);
      const checked =
        typeof allowed === 'string' ? allowed : (this.machines.problem(allowed) ?? allowed);
      if (typeof checked === 'string') {
        admitted.rejected.push({ tool: suggestion.tool, reason: checked });
      } else if (this.shown >= AI_SUGGESTIONS_MAX) {
        admitted.rejected.push({ tool: suggestion.tool, reason: SUGGESTIONS_FULL_REASON });
      } else {
        admitted.shown.push(checked);
        this.shown += 1;
      }
    }
    this.calls.set(toolCallId, admitted);
    return admitted;
  }
}

/** What the model reads back from a `suggest` call: how many the page shows, and why any is not. */
export function suggestAnswer(
  input: SuggestInput,
  budget: SuggestionBudget = new SuggestionBudget(),
  toolCallId = ''
): {
  shown: number;
  /** Said here and not in the instructions, which every request pays for. */
  where?: string;
  rejected?: RejectedSuggestion[];
} {
  const { shown, rejected } = budget.admit(toolCallId, input);
  return {
    shown: shown.length,
    ...(shown.length > 0 ? { where: 'as buttons below your reply' } : {}),
    ...(rejected.length > 0 ? { rejected } : {}),
  };
}

/**
 * A suggestion the page sent back with an earlier reply, checked again before the model or the
 * store reads it (review finding ffa7867c.4): the command must still pass the contract
 * (`prepareCommand`: a known, dispatchable command and arguments it declares), and its CLI line is
 * rebuilt from the suggestion's own pathKey, params and positionals (which the contract check
 * just passed) rather than taken from the page, so a page cannot plant text in
 * the executor-labelled offer note. Null for a suggestion the contract refuses.
 */
export function recheckedSuggestion(suggestion: AiSuggestion): AiSuggestion | null {
  try {
    prepareCommand(suggestion.pathKey, suggestion.params, suggestion.positionals);
  } catch (error) {
    if (error instanceof CommandRejected) return null;
    throw error;
  }
  const parsed = AiSuggestionSchema.safeParse({
    ...suggestion,
    commandLine: cliLineOf(suggestion),
  });
  return parsed.success ? parsed.data : null;
}

/** The page-sent suggestions of one earlier reply that still pass the contract, with rebuilt lines. */
export function recheckedSuggestions(
  suggestions: readonly AiSuggestion[] | undefined
): AiSuggestion[] {
  return (suggestions ?? []).flatMap((s) => {
    const checked = recheckedSuggestion(s);
    return checked ? [checked] : [];
  });
}
