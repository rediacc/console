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
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { z } from 'zod';
import { checkedCommandOf } from './tools.js';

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
  'Offers next commands as Run and "Open in console" actions: each names a tool, its exact input and a short label such as "Start mail:testa". Runs nothing.';

/** One suggestion that was not shown, and why. */
export interface RejectedSuggestion {
  tool: string;
  reason: string;
}

/** One suggestion as it may be shown, or why it may not. */
function checkOne(suggestion: SuggestInput['suggestions'][number]): AiSuggestion | string {
  const spec = listProxyTools().find((entry) => entry.name === suggestion.tool);
  if (!spec) return `There is no ${suggestion.tool} tool.`;
  const checked = checkedCommandOf(spec, suggestion.input ?? {});
  if ('reason' in checked) return checked.reason;
  const parsed = AiSuggestionSchema.safeParse({
    ...checked.command,
    commandLine: cliLineOf(checked.command),
    ...(suggestion.label ? { label: suggestion.label } : {}),
  });
  return parsed.success ? parsed.data : 'An argument value is not a plain value.';
}

/** The suggestions of one call that may be shown, and the ones that may not. */
export function checkSuggestions(input: SuggestInput): {
  valid: AiSuggestion[];
  rejected: RejectedSuggestion[];
} {
  const valid: AiSuggestion[] = [];
  const rejected: RejectedSuggestion[] = [];
  for (const suggestion of input.suggestions) {
    const checked = checkOne(suggestion);
    if (typeof checked === 'string') rejected.push({ tool: suggestion.tool, reason: checked });
    else valid.push(checked);
  }
  return { valid, rejected };
}

/** What the model reads back from a `suggest` call. */
export function suggestAnswer(input: SuggestInput): {
  shown: number;
  rejected?: RejectedSuggestion[];
} {
  const { valid, rejected } = checkSuggestions(input);
  return { shown: valid.length, ...(rejected.length > 0 ? { rejected } : {}) };
}
