/**
 * The model's UI tools (AI3 of agent/plans/PLAN-console-ai-assistant.md, D1): `plan` shows the
 * steps the model intends to take as a checklist, `present` shows a structured answer (a
 * table, a status line, or choice chips), and `suggest` offers next commands as Run and
 * "Open in console" actions (suggest.ts). None runs anything: the input is validated against
 * the wire schema, the loop turns the call into its own typed `plan` or `present` event in place of
 * a `tool_call`/`tool_result` pair, and the model reads a one-line acknowledgement.
 *
 * The names are reserved: a registry tool can never be called `plan`, `present` or `suggest`, and a test
 * holds that.
 */

import { AI_PLAN_TOOL, AI_PRESENT_TOOL, AI_SUGGEST_TOOL } from '@rediacc/shared/ai/suggestion';
import { type AiEvent, AiPresentCardSchema } from '@rediacc/shared/cli-contract/wire';
import { type ToolSet, tool } from 'ai';
import { z } from 'zod';
import {
  SUGGEST_DESCRIPTION,
  SuggestInputSchema,
  SuggestionBudget,
  suggestAnswer,
} from './suggest.js';

export const PLAN_TOOL = AI_PLAN_TOOL;
export const PRESENT_TOOL = AI_PRESENT_TOOL;
export const SUGGEST_TOOL = AI_SUGGEST_TOOL;

/** The tool names the loop renders as their own events. */
export const UI_TOOL_NAMES: ReadonlySet<string> = new Set([PLAN_TOOL, PRESENT_TOOL, SUGGEST_TOOL]);

const PlanInputSchema = z.strictObject({
  steps: z
    .array(z.strictObject({ title: z.string().min(1).max(500) }))
    .min(1)
    .max(30),
});

const PresentInputSchema = z.strictObject({ card: AiPresentCardSchema });

/** What a UI tool answers the model: nothing it could read as data from the user. */
const SHOWN = { shown: true } as const;

/**
 * The `plan`, `present` and `suggest` tools of one turn. `budget` is the turn's suggestion count,
 * shared with {@link uiEventOf} so the model's answer and the streamed event agree.
 */
export function uiTools(budget: SuggestionBudget = new SuggestionBudget()): ToolSet {
  return {
    [PLAN_TOOL]: tool({
      description:
        'Shows the user the intended steps as a checklist before commands run. Runs nothing.',
      inputSchema: PlanInputSchema,
      execute: () => Promise.resolve(SHOWN),
    }),
    [PRESENT_TOOL]: tool({
      description:
        'Shows the user a structured answer: a table, a status line, or choice chips to pick from. Runs nothing.',
      inputSchema: PresentInputSchema,
      execute: () => Promise.resolve(SHOWN),
    }),
    [SUGGEST_TOOL]: tool({
      description: SUGGEST_DESCRIPTION,
      inputSchema: SuggestInputSchema,
      execute: (input, { toolCallId }) => Promise.resolve(suggestAnswer(input, budget, toolCallId)),
    }),
  };
}

/** The typed event of a UI tool call, or null when the name is not a UI tool or the input does not parse. */
export function uiEventOf(
  part: {
    toolCallId: string;
    toolName: string;
    input: unknown;
  },
  budget: SuggestionBudget = new SuggestionBudget()
): AiEvent | null {
  if (part.toolName === PLAN_TOOL) {
    const parsed = PlanInputSchema.safeParse(part.input);
    return parsed.success
      ? { type: 'plan', toolCallId: part.toolCallId, steps: parsed.data.steps }
      : null;
  }
  if (part.toolName === PRESENT_TOOL) {
    const parsed = PresentInputSchema.safeParse(part.input);
    return parsed.success
      ? { type: 'present', toolCallId: part.toolCallId, card: parsed.data.card }
      : null;
  }
  return part.toolName === SUGGEST_TOOL
    ? suggestEventOf(part.toolCallId, part.input, budget)
    : null;
}

/**
 * The `suggest` event of a call: its suggestions the contract accepts and the turn's cap admits,
 * or null when none is.
 */
function suggestEventOf(
  toolCallId: string,
  input: unknown,
  budget: SuggestionBudget
): AiEvent | null {
  const parsed = SuggestInputSchema.safeParse(input);
  if (!parsed.success) return null;
  const { shown } = budget.admit(toolCallId, parsed.data);
  return shown.length > 0 ? { type: 'suggest', toolCallId, suggestions: shown } : null;
}
