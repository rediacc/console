/**
 * The model's UI tools (AI3 of agent/plans/PLAN-console-ai-assistant.md, D1): `plan` shows the
 * steps the model intends to take as a checklist, `present` shows a structured answer (a
 * table, a status line, or choice chips), `suggest` offers next commands as Run and
 * "Open in console" actions (suggest.ts), and `ask_user` puts one to four multiple-choice
 * questions to the user (operator ruling 2026-12-01; shared `ai/question.ts`). A call of
 * `ask_user` ends the turn after its step ({@link stopOnQuestion}); the page sends the answers as
 * the next turn's user message, which the executor hands the model as this call's result
 * (ai-chat-history.ts). None runs anything: the input is validated against
 * the wire schema, the loop turns the call into its own typed `plan` or `present` event in place of
 * a `tool_call`/`tool_result` pair, and the model reads a one-line acknowledgement.
 *
 * `ask_form` (agent/plans/PLAN-ai-ask-form.md D2) is reserved here too, but it is not one of
 * {@link uiTools}: its check needs the chat's config, principal and policy, so the serve tool host
 * builds it (form-tool.ts). Its call streams no `tool_call`; a shown form streams as the typed `form`
 * event carrying the token the host mints ({@link uiEventOf} with a {@link FormIssuer}), and a
 * refused one streams nothing, since the model reads the refusal and corrects the call.
 *
 * The names are reserved: a registry tool can never be called `plan`, `present`, `suggest`,
 * `ask_user` or `ask_form`, and a test holds that.
 */

import { AI_CHANGE_LIST_TOOL } from '@rediacc/shared/ai/change-list';
import {
  AI_ASK_FORM_TOOL,
  type AskFormInput,
  AskFormInputSchema,
  formLayoutOf,
} from '@rediacc/shared/ai/form';
import { entryOfForm, layoutAsks } from '@rediacc/shared/ai/form-asks';
import {
  AI_ASK_USER_TOOL,
  AI_QUESTION_DESCRIPTION_MAX,
  AI_QUESTION_HEADER_MAX,
  AI_QUESTION_LABEL_MAX,
  AI_QUESTION_OPTIONS_MAX,
  AI_QUESTION_OPTIONS_MIN,
  AI_QUESTION_TEXT_MAX,
  AI_QUESTIONS_MAX,
  type AiQuestion,
  AskUserInputSchema,
} from '@rediacc/shared/ai/question';
import { AI_PLAN_TOOL, AI_PRESENT_TOOL, AI_SUGGEST_TOOL } from '@rediacc/shared/ai/suggestion';
import { getCommand } from '@rediacc/shared/cli-contract';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { type StopCondition, type ToolSet, tool } from 'ai';
import { z } from 'zod';
import { shownListOf } from './change-list.js';
import { formAsksOf } from './form-blueprints.js';
import { type EmptiedField, isFormShown, type KeptValues, withKept } from './form-tool.js';
import { cardOfOutput, presentTool } from './present-table.js';
import {
  SUGGEST_DESCRIPTION,
  SuggestInputSchema,
  SuggestionBudget,
  suggestAnswer,
} from './suggest.js';

export const PLAN_TOOL = AI_PLAN_TOOL;
export const PRESENT_TOOL = AI_PRESENT_TOOL;
export const SUGGEST_TOOL = AI_SUGGEST_TOOL;
export const ASK_USER_TOOL = AI_ASK_USER_TOOL;
export const ASK_FORM_TOOL = AI_ASK_FORM_TOOL;

/** Mints the single-use token of one shown form, bound by the host to its principal and conversation. */
export type FormIssuer = (request: { toolCallId: string; form: AskFormInput }) => string;

/** The tool names the loop renders as their own events. */
export const UI_TOOL_NAMES: ReadonlySet<string> = new Set([
  PLAN_TOOL,
  PRESENT_TOOL,
  SUGGEST_TOOL,
  ASK_USER_TOOL,
  ASK_FORM_TOOL,
  AI_CHANGE_LIST_TOOL,
]);

/** The system prompt's rule for the question card. */
export const ASK_USER_RULE =
  'To ask which repository or machine is meant, or between options, call ask_user, never in prose; always ask, never assume, before a choice that can lose data.';

const ASK_USER_DESCRIPTION =
  'Asks the user one to four multiple-choice questions as a card with numbered options, a free-text answer and Skip, and pauses the turn until the answers arrive as the result of this call. Use it rather than asking in prose whenever the next step needs a decision between options, and always before a choice that can lose data (a delete, an overwrite, a restore over live data, which repo or machine a destructive command targets). Each question has a short header (a few words), the question, two to fifty options with a label and an optional description (the card shows four and names the rest), optional multiSelect, and an optional recommended flag on the option to suggest. Runs nothing.';

/** What `ask_user` answers within its own step; the turn stops before the model reads it. */
const ASKED = { status: 'question_asked' } as const;

/** A stop condition that ends the turn after a step that put a question card to the user. */
export const stopOnQuestion: StopCondition<ToolSet> = ({ steps }) =>
  steps.at(-1)?.toolResults.some((part) => part.toolName === ASK_USER_TOOL) ?? false;

/**
 * A stop condition that ends the turn after a step whose tool results include a call the executor
 * sent its own question card for (GR4), the way {@link stopOnQuestion} does for `ask_user`.
 */
export const stopOnGuardQuestion =
  (asked: (toolCallId: string) => boolean): StopCondition<ToolSet> =>
  ({ steps }) =>
    steps.at(-1)?.toolResults.some((part) => asked(part.toolCallId)) ?? false;

/** The tools that only show something, after which nothing is left to say. */
const SHOWS_ONLY: ReadonlySet<string> = new Set([PRESENT_TOOL, SUGGEST_TOOL]);

/**
 * A stop condition that ends the turn after a step that wrote its words and showed its card: a further call of the model
 * would only say the same again. A turn with a plan goes on, since its card may be a report on the way, and so does a step
 * whose words lead on (a colon, no end of a sentence) or whose card was refused.
 */
export const stopAfterCard: StopCondition<ToolSet> = ({ steps }) => {
  const last = steps.at(-1);
  if (!last || !/[.!?。！？।؟]["')\]*_]*$/u.test(last.text.trim())) return false;
  const { toolCalls, toolResults } = last;
  const isShown = toolResults.every(
    ({ output }) => (output as { shown?: boolean } | undefined)?.shown !== false
  );
  return (
    isShown &&
    toolCalls.some(({ toolName }) => toolName === PRESENT_TOOL) &&
    toolCalls.every(({ toolName }) => SHOWS_ONLY.has(toolName)) &&
    toolResults.length === toolCalls.length &&
    !steps.some((step) => step.toolCalls.some(({ toolName }) => toolName === PLAN_TOOL))
  );
};

const PlanInputSchema = z.strictObject({
  steps: z
    .array(z.strictObject({ title: z.string().min(1).max(500) }))
    .min(1)
    .max(30),
});

const AskedOptionSchema = z.strictObject({
  label: z.string().trim().min(1).max(AI_QUESTION_LABEL_MAX),
  description: z.string().max(AI_QUESTION_DESCRIPTION_MAX).optional(),
  recommended: z.boolean().optional(),
});

/**
 * The most options the model may give one question. A card holds {@link AI_QUESTION_OPTIONS_MAX}, which
 * installed clients check, so {@link cardQuestionOf} names the others in the question.
 */
const ASKED_OPTIONS_MAX = 50;

const AskedQuestionSchema = z
  .strictObject({
    header: z.string().trim().min(1).max(AI_QUESTION_HEADER_MAX),
    question: z.string().trim().min(1).max(AI_QUESTION_TEXT_MAX),
    options: z.array(AskedOptionSchema).min(AI_QUESTION_OPTIONS_MIN).max(ASKED_OPTIONS_MAX),
    multiSelect: z.boolean().optional(),
  })
  .refine((q) => new Set(q.options.map((o) => o.label)).size === q.options.length, {
    message: 'each option of a question needs its own label',
    path: ['options'],
  });

type AskedQuestion = z.infer<typeof AskedQuestionSchema>;

/**
 * What the model may put in an `ask_user` call: a subset of the shared card. `approver`, `stepDigest`
 * and `proceed` route a card and clear a data-loss hold, so only the executor's own builders set
 * them (fix-questions.ts); a call naming one is refused.
 */
const ModelAskUserInputSchema = z.strictObject({
  questions: z.array(AskedQuestionSchema).min(1).max(AI_QUESTIONS_MAX),
});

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
    [PRESENT_TOOL]: presentTool(),
    [SUGGEST_TOOL]: tool({
      description: SUGGEST_DESCRIPTION,
      inputSchema: SuggestInputSchema,
      execute: (input, { toolCallId }) => Promise.resolve(suggestAnswer(input, budget, toolCallId)),
    }),
    [ASK_USER_TOOL]: tool({
      description: ASK_USER_DESCRIPTION,
      inputSchema: ModelAskUserInputSchema,
      execute: () => Promise.resolve(ASKED),
    }),
  };
}

/**
 * The typed event of a UI tool call, or null when the name is not a UI tool or the input does not
 * parse. An `ask_form` call is an event only when its check answered that the form shows and the
 * host lends `issueForm`, which mints the token the event carries.
 */
export function uiEventOf(
  part: {
    toolCallId: string;
    toolName: string;
    input: unknown;
    output?: unknown;
  },
  budget: SuggestionBudget = new SuggestionBudget(),
  issueForm?: FormIssuer
): AiEvent | null {
  if (part.toolName === ASK_FORM_TOOL) return formEventOf(part, issueForm);
  if (part.toolName === AI_CHANGE_LIST_TOOL) return listEventOf(part, issueForm);
  if (part.toolName === SUGGEST_TOOL) return suggestEventOf(part.toolCallId, part.input, budget);
  return cardEventOf(part, budget.originals);
}

/** The names of `labels` that fit in `room` characters after a question, and the number of the others. */
function alsoNamed(labels: readonly string[], room: number): string {
  for (let shown = labels.length; shown > 0; shown--) {
    const more = labels.length - shown;
    const text = ` (+ ${labels.slice(0, shown).join(', ')}${more > 0 ? `, ${more} more` : ''})`;
    if (text.length <= room) return text;
  }
  const count = ` (+ ${labels.length} more)`;
  return count.length <= room ? count : '';
}

/** Words of a question after which something may be gone, in the languages the chat is mostly used in. */
const LOSS =
  /\b(delet|remov|destroy|discard|throw|get rid|clean|wip(e|ing)|eras|sil(?!e|v|k|ic|l|o)|kald\u0131r)|l\u00f6sch|entfern|elimin|borrar|supprim|effac|\u524a\u9664/i;

/** The repository a label names: "shop", "shop:test" or "shop (live)". */
const repoOf = (label: string): string => label.split(/[\s(]/)[0] ?? label;

/**
 * The options in the order a card shows them (operator ruling of 2026-12-23). A person who clicks the first
 * button lost an original, so it comes last, and is never recommended, when the question is about a loss or
 * chooses among an original and its own copies.
 */
function safeOrder(asked: AskedQuestion, originals: ReadonlySet<string>): AskedQuestion['options'] {
  const isOriginal = (o: { label: string }) => originals.has(repoOf(o.label));
  const own = asked.options.filter(isOriginal);
  const copies = asked.options.filter((o) => repoOf(o.label).includes(':'));
  const families = new Set([...own, ...copies].map((o) => repoOf(o.label).split(':')[0]));
  const amongCopies = own.length > 0 && copies.length > 0 && families.size === 1;
  if (!amongCopies && !LOSS.test(`${asked.header} ${asked.question}`)) return asked.options;
  return [
    ...asked.options.filter((o) => !isOriginal(o)),
    ...own.map(({ recommended: _, ...option }) => option),
  ];
}

/** The question a card shows: its first options, the recommended one among them, and the others by name. */
function cardQuestionOf(asked: AskedQuestion, originals: ReadonlySet<string>): AiQuestion {
  const options = safeOrder(asked, originals);
  if (options.length <= AI_QUESTION_OPTIONS_MAX) return { ...asked, options };
  const first = options.filter((o) => o.recommended === true);
  const ordered = [...first, ...options.filter((o) => o.recommended !== true)];
  const others = ordered.slice(AI_QUESTION_OPTIONS_MAX).map((o) => o.label);
  return {
    ...asked,
    question: `${asked.question}${alsoNamed(others, AI_QUESTION_TEXT_MAX - asked.question.length)}`,
    options: ordered.slice(0, AI_QUESTION_OPTIONS_MAX),
  };
}

/** The questions of an `ask_user` call: the model's lists made to fit a card, or a card the executor built. */
function questionsOf(input: unknown, originals: ReadonlySet<string>): AiQuestion[] | null {
  const asked = ModelAskUserInputSchema.safeParse(input);
  if (asked.success) return asked.data.questions.map((q) => cardQuestionOf(q, originals));
  const card = AskUserInputSchema.safeParse(input);
  return card.success ? card.data.questions : null;
}

/** The event of a `plan`, `present` or `ask_user` call, or null for another name or an input outside its schema. */
function cardEventOf(
  part: {
    toolCallId: string;
    toolName: string;
    input: unknown;
    output?: unknown;
  },
  originals: ReadonlySet<string>
): AiEvent | null {
  if (part.toolName === PLAN_TOOL) {
    const parsed = PlanInputSchema.safeParse(part.input);
    return parsed.success
      ? { type: 'plan', toolCallId: part.toolCallId, steps: parsed.data.steps }
      : null;
  }
  if (part.toolName === PRESENT_TOOL) {
    const card = cardOfOutput(part.input, part.output);
    return card ? { type: 'present', toolCallId: part.toolCallId, card } : null;
  }
  if (part.toolName === ASK_USER_TOOL) {
    const questions = questionsOf(part.input, originals);
    return questions ? { type: 'question', toolCallId: part.toolCallId, questions } : null;
  }
  return null;
}

/** The form without the targets the check emptied (form-tool.ts): the person fills those in. */
function withoutEmptied(form: AskFormInput, output: unknown): AskFormInput {
  const { emptied = [] } = output as { emptied?: EmptiedField[] };
  if (emptied.length === 0) return form;
  return {
    ...form,
    commands: form.commands.map((command, index) => ({
      ...command,
      values: Object.fromEntries(
        Object.entries(command.values ?? {}).filter(
          ([name]) => !emptied.some((e) => e.command === index && e.field === name)
        )
      ),
    })),
  };
}

/** The `form` event of a shown `ask_form` call: its input, the layout the executor computes once, and a fresh token. */
function formEventOf(
  part: { toolCallId: string; input: unknown; output?: unknown },
  issueForm: FormIssuer | undefined
): AiEvent | null {
  if (!issueForm || !isFormShown(part.output)) return null;
  const parsed = AskFormInputSchema.safeParse(part.input);
  if (!parsed.success) return null;
  const { kept = [] } = part.output as { kept?: KeptValues[] };
  const form = withKept(withoutEmptied(parsed.data, part.output), kept);
  return {
    type: 'form',
    toolCallId: part.toolCallId,
    formToken: issueForm({ toolCallId: part.toolCallId, form }),
    form,
    layout: {
      ...formLayoutOf(form, entryOfForm(form, getCommand, formAsksOf)),
      ...layoutAsks(form, formAsksOf),
    },
  };
}

/** The `form` event of a shown list of changes: a form of its own kind, with what its check found. */
function listEventOf(
  part: { toolCallId: string; output?: unknown },
  issueForm: FormIssuer | undefined
): AiEvent | null {
  const shown = shownListOf(part.output);
  if (!issueForm || !shown) return null;
  const { form, list } = shown;
  const { toolCallId } = part;
  return {
    ...{ type: 'form', toolCallId, formToken: issueForm({ toolCallId, form }), form, list },
    layout: formLayoutOf(form, getCommand),
  };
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
