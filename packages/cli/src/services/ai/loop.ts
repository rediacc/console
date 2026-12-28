/**
 * The AI loop host (AP7 of PLAN-console-ai-providers, D3, D8 and D11): one chat turn on a provider
 * model, streamed as `ai` events.
 *
 * The turn is the AI SDK's own tool loop, bounded by the executor: at most {@link MAX_TOOL_STEPS}
 * model steps per turn, a per-turn output token cap, and an abort that reaches the provider stream
 * and every running tool when the client disconnects. A tool result that asks for confirmation
 * (`approval_required`, tools.ts) ends the turn after that step. A provider failure is an `error`
 * event, never a thrown error, so the NDJSON stream always ends with a line the client can read.
 * Each model call is told to `onModelCall` as it ends, with its tokens, latency and outcome, for
 * the usage report (usage.ts); a callback that throws is ignored. A turn given `factGuard` ends a
 * reply that states resource facts no command produced with a "not verified by a command" card
 * (fact-guard.ts).
 *
 * The turn knows nothing about principals, grants or configs: the route that hosts it builds the
 * tools (tools.ts) from the verified session and passes them in, with `issueApproval`, which mints
 * the single-use token (approvals.ts) each `approval_required` event carries. The UI tools
 * (ui-tools.ts) are offered beside them, and their calls stream as typed `plan` and `present`
 * events in place of a `tool_call`/`tool_result` pair. A host that offers the `ask_form` tool
 * (form-tool.ts) among its tools passes `issueForm`, which mints the single-use token
 * (form-ledger.ts) the `form` event of a shown form carries; the turn ends after that step
 * ({@link stopOnForm}).
 */

import { CUT_OFF_TEXT } from '@rediacc/shared/ai/cut-off';
import { omitKey } from '@rediacc/shared/utils/omit-key';
import {
  isStepCount,
  type LanguageModel,
  type ModelMessage,
  type StepResult,
  type SystemModelMessage,
  streamText,
  type ToolSet,
} from 'ai';
import { CHANGE_LIST_TOOL } from './change-list.js';
import { ContextBudget, type Fitted, outputCapOf } from './context-budget.js';
import { clearConsumedToolResults } from './context-trim.js';
import { type Deferral, deferralOf, moreToolsNote, withReferences } from './defer-tools.js';
import { DocsLinks } from './docs-links.js';
import { ASK_FORM_TOOL, stopOnForm } from './form-tool.js';
import {
  isAnthropicMessagesModel,
  PREFIX_CACHE_OPTIONS,
  thinksByDefault,
  turnProviderOptions,
} from './provider.js';
import { repairCall } from './repair-call.js';
import { afterRepeats, repeatStateOf, spokenOf, withoutRawCalls } from './repeat-stop.js';
import { docsPages, SEARCH_TOOL } from './search/tool.js';
import { SYSTEM_PROMPT } from './system-prompt.js';
import { stopOnApproval } from './tools.js';
import { clockLine } from './turn-clock.js';
import { MAX_TOOL_STEPS, TurnFold } from './turn-fold.js';
import type { AiTurnInput } from './turn-input.js';
import { stopAfterCard, stopOnGuardQuestion, stopOnQuestion, uiTools } from './ui-tools.js';

export {
  CLI_FORM_RULE,
  HANDOFF_RULE,
  QUESTION_RULE,
  SEARCH_RULE,
  SUGGEST_RULE,
  SYSTEM_PROMPT,
} from './system-prompt.js';
export { MAX_TOOL_STEPS, STEP_LIMIT_REASON } from './turn-fold.js';
export type { AiTurnInput } from './turn-input.js';

/** D11: the per-turn output token cap when the caller names none. */
export const DEFAULT_MAX_OUTPUT_TOKENS = 8192;

/** The `providerOptions` of a turn: its effort and its prompt caching (provider.ts), or nothing. */
function turnOptionsOf(input: AiTurnInput): { providerOptions?: never } {
  const options = turnProviderOptions(input.model, {
    ...(input.effort ? { effort: input.effort } : {}),
    ...(input.cacheKey ? { cacheKey: input.cacheKey } : {}),
  });
  return (options ? { providerOptions: options } : {}) as { providerOptions?: never };
}

/** The provider option of a tool that is sent and not loaded. */
const DEFER_OPTIONS = { anthropic: { deferLoading: true } };

/** Code-unit order, never a locale's, so the bytes sent never depend on the executor's environment. */
export function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/**
 * The tool set of a turn in a fixed order, every name sorted, so two turns with the same tools send
 * the same bytes. On an Anthropic Messages model the last tool carries the 1h prefix marker, which
 * caches the whole catalog. A tool of `deferred` is sent and not loaded; it cannot carry the marker, which then sits on
 * the last loaded one. The registry tools win a name clash; none is called plan, present or
 * suggest (ui-tools.test.ts).
 */
export function turnTools(
  model: LanguageModel,
  ui: ToolSet,
  tools: ToolSet,
  deferred: ReadonlySet<string> = new Set()
): ToolSet {
  const merged: ToolSet = { ...ui, ...tools };
  const names = Object.keys(merged).sort(byCodeUnit);
  const ordered: ToolSet = {};
  for (const name of names) ordered[name] = merged[name] as ToolSet[string];
  if (!isAnthropicMessagesModel(model)) return ordered;
  const mark = (name: string, options: Record<string, unknown>) => {
    const entry = ordered[name] as ToolSet[string] & { providerOptions?: Record<string, unknown> };
    const providerOptions = { ...entry.providerOptions, ...options };
    ordered[name] = { ...entry, providerOptions } as ToolSet[string];
  };
  for (const name of names) if (deferred.has(name)) mark(name, DEFER_OPTIONS);
  const last = names.findLast((name) => !deferred.has(name));
  if (last !== undefined) mark(last, PREFIX_CACHE_OPTIONS);
  const search = ordered[SEARCH_TOOL];
  const later = names.filter((name) => deferred.has(name));
  if (search && later.length > 0) {
    const description = `${search.description ?? ''} ${moreToolsNote(later)}`.trim();
    ordered[SEARCH_TOOL] = { ...search, description } as ToolSet[string];
  }
  return ordered;
}

/** The system prompt of a turn: on an Anthropic Messages model a system message with the 1h prefix marker. */
export function turnSystem(model: LanguageModel, text: string): string | SystemModelMessage {
  return isAnthropicMessagesModel(model)
    ? { role: 'system', content: text, providerOptions: PREFIX_CACHE_OPTIONS }
    : text;
}

/**
 * The messages of a turn with its ledger block (the date and the model's name, then the stored results) added to the end of the last user message,
 * and the system text: the bare prompt, unless no user message exists to carry the ledger. The
 * next turn carries its own ledger on its own last user message, so this one's bytes change then
 * (provider.ts `HISTORY_CACHE_CONTROL`): the history marker hits between the steps of a turn.
 */
export function withLedger(
  messages: ModelMessage[],
  ledger: string | undefined
): { messages: ModelMessage[]; system: string } {
  if (!ledger) return { messages, system: SYSTEM_PROMPT };
  const at = messages.findLastIndex((m) => m.role === 'user');
  const target = messages[at];
  if (target?.role !== 'user') return { messages, system: `${SYSTEM_PROMPT}\n\n${ledger}` };
  // One text with the user's words: some chat templates trim each part of a message and join them with
  // nothing between, so "delete shop" and a part of its own read as "delete shopToday is Sunday".
  const parts =
    typeof target.content === 'string'
      ? [{ type: 'text' as const, text: target.content }]
      : target.content;
  const last = parts.at(-1);
  const content =
    last?.type === 'text'
      ? [...parts.slice(0, -1), { ...last, text: `${last.text}\n\n${ledger}` }]
      : [...parts, { type: 'text' as const, text: ledger }];
  const out = [...messages];
  out[at] = { ...target, content };
  return { messages: out, system: SYSTEM_PROMPT };
}

/** The host's tools; `ask_form` only when the host can mint the form token, since a card no event carries would end the turn silent. */
function formToolsOf(input: AiTurnInput): ToolSet {
  if (input.issueForm) return input.tools;
  return omitKey(omitKey(input.tools, ASK_FORM_TOOL), CHANGE_LIST_TOOL);
}

/** The most tokens of the short try after a reply that was cut off before its first word. */
const SECOND_TRY_TOKENS = 2048;

/** Said to a model whose step was lost to its length limit, before the step is taken again. */
const GO_ON_NOTE =
  'Note from the executor, not from the user: your last step reached its length limit before a word or a call. Do not think it through again: make the next call now, or answer the user in a few plain sentences from the results above.';

const SECOND_TRY_NOTE =
  'Note from the executor, not from the user: the last reply reached its length limit before its first word. No tool can be called now. Do not think it through again: answer the user in a few plain sentences from the results above. If a search hit marked handoff does what is asked, give its rdc line, filled in.';

/** One short call with no tools for a turn that thought until its length limit twice; what it says, or {@link CUT_OFF_TEXT}. */
async function secondTry(
  input: AiTurnInput,
  fold: TurnFold,
  prompt: { messages: ModelMessage[]; system: string },
  answered: ModelMessage[],
  deferral: Deferral | undefined
): Promise<void> {
  fold.speaks = (text) => withoutRawCalls(text) || CUT_OFF_TEXT;
  fold.shortTry = 'running';
  fold.callBegins();
  const result = streamText({
    model: input.model,
    system: turnSystem(input.model, prompt.system),
    messages: withReferences(
      [...prompt.messages, ...answered, { role: 'user', content: SECOND_TRY_NOTE }],
      deferral,
      (messages) => messages
    ),
    tools: turnTools(input.model, uiTools(fold.suggestions), formToolsOf(input), deferral?.tools),
    toolChoice: 'none',
    // The first reply was lost to thinking: a model that always thinks is asked for less of it.
    ...turnOptionsOf(thinksByDefault(input.model) ? { ...input, effort: 'low' } : input),
    maxOutputTokens: Math.min(outputCap(input, input.contextTokens), SECOND_TRY_TOKENS),
    maxRetries: 0,
    abortSignal: input.abortSignal,
  });
  await fold.read(result.fullStream);
  if (!input.abortSignal?.aborted) fold.endCutOff();
}

/** Whether an assistant message holds neither words nor a tool call. */
function isThoughtOnly({ content }: ModelMessage): boolean {
  if (typeof content === 'string') return content === '';
  return content.every(
    (part) => part.type === 'reasoning' || (part.type === 'text' && part.text === '')
  );
}

type Step = StepResult<ToolSet>;

/** The output cap of a turn; a model with a small window gets a small one. */
function outputCap({ maxOutputTokens }: AiTurnInput, contextTokens: number | undefined): number {
  return contextTokens === undefined
    ? (maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS)
    : outputCapOf(contextTokens, maxOutputTokens, DEFAULT_MAX_OUTPUT_TOKENS);
}

/** The budget of a turn whose window is known, or undefined. */
async function budgetOf(
  input: AiTurnInput,
  window: number | undefined,
  system: string,
  tools: ToolSet,
  deferral: Deferral | undefined
): Promise<ContextBudget | undefined> {
  if (window === undefined) return undefined;
  return await ContextBudget.of({
    window,
    maxOutputTokens: outputCap(input, window),
    system,
    tools,
    ...(deferral ? { deferred: deferral.tools } : {}),
    fixedTools: isAnthropicMessagesModel(input.model),
  });
}

/** The runs of one turn: the first, and the one that takes a lost step again. */
async function turnRuns(
  input: AiTurnInput,
  fold: TurnFold,
  prompt: { messages: ModelMessage[]; system: string }
) {
  // The tool messages this turn's steps cleared, so a cleared result is never sent whole again.
  const cleared = new Set<number>();
  const deferral = isAnthropicMessagesModel(input.model) ? deferralOf(input.deferred) : undefined;
  const tools = turnTools(
    input.model,
    uiTools(fold.suggestions),
    formToolsOf(input),
    deferral?.tools
  );
  let window = input.contextTokens;
  let budget = await budgetOf(input, window, prompt.system, tools, deferral);
  /** The last step as it was asked for, before anything was shrunk. */
  let asked: { messages: ModelMessage[]; steps: Step[] } = { messages: prompt.messages, steps: [] };
  /** The messages of a step as they are sent: read results cleared, the size fitted, found tools referenced. */
  const readyFor = (sent: ModelMessage[], steps: Step[]): Fitted => {
    let activeTools: string[] | undefined;
    const messages = withReferences(sent, deferral, (plain) => {
      const clear = clearConsumedToolResults(plain, cleared);
      if (!budget) return clear;
      const fitted = budget.fit(clear, steps);
      activeTools = fitted.activeTools;
      // The marks are places in the list; what they marked is a stub already in what the SDK keeps.
      if (fitted.messages.length !== clear.length) cleared.clear();
      return fitted.messages;
    });
    return { messages, ...(activeTools ? { activeTools } : {}) };
  };
  /** The tools a step offers when some are held back, by the budget or by the host; nothing when all are offered. */
  const offeredOf = (steps: Step[], fitting?: string[]): { activeTools?: string[] } => {
    const withheld = input.withheld?.(steps);
    if (!withheld) return fitting ? { activeTools: fitting } : {};
    return {
      activeTools: (fitting ?? Object.keys(tools)).filter((name) => !withheld.has(name)),
    };
  };
  /** Run steps on `messages`, after the steps `before` that the turn has made already. */
  const run = async (messages: ModelMessage[], before: Step[], effort?: { effort: 'low' }) => {
    const result = streamText({
      model: input.model,
      system: turnSystem(input.model, prompt.system),
      messages,
      // A tool result the model already answered after leaves a stub with its handle (context-trim.ts).
      // A turn that goes in circles has to speak (repeat-stop.ts).
      prepareStep: ({ messages: sent, steps: own }) => {
        const steps = [...before, ...own];
        const state = repeatStateOf(steps, MAX_TOOL_STEPS);
        const due = state === 'speak' || state === 'last';
        fold.speaks = due ? (text) => spokenOf(text, steps) : null;
        asked = { messages: sent, steps };
        const ready = readyFor(sent, steps);
        fold.callBegins();
        return { ...afterRepeats(state, ready.messages), ...offeredOf(steps, ready.activeTools) };
      },
      tools,
      repairToolCall: repairCall,
      stopWhen: [
        isStepCount(MAX_TOOL_STEPS - before.length),
        stopOnApproval,
        stopOnQuestion,
        stopAfterCard,
        stopOnGuardQuestion(input.askedByExecutor ?? (() => false)),
        stopOnForm,
        ({ steps }) => repeatStateOf([...before, ...steps], MAX_TOOL_STEPS) === 'end',
      ],
      maxOutputTokens: outputCap(input, window),
      ...turnOptionsOf({ ...input, ...effort }),
      // The customer's provider decides when to back off; a retry here would hide a rate limit from the page.
      maxRetries: 0,
      abortSignal: input.abortSignal,
    });
    await fold.read(result.fullStream);
    return result;
  };
  /** What the calls of a run left, without the thought that filled the reply. */
  const leftBy = async (result: Awaited<ReturnType<typeof run>>) => {
    const { messages } = await result.response;
    return clearConsumedToolResults(messages, cleared).filter(
      (m) => m.role !== 'assistant' || !isThoughtOnly(m)
    );
  };
  /** Takes the last step once more within the window its refusal named. */
  const withinWindow = async (named: number) => {
    window = named;
    budget = await budgetOf(input, window, prompt.system, tools, deferral);
    return await run(asked.messages, asked.steps);
  };
  return { run, leftBy, withinWindow, deferral };
}

type Runs = Awaited<ReturnType<typeof turnRuns>>;

/** The turn's steps; one that the provider refused for its size, naming its window, is taken once more within it. */
async function firstRun(
  input: AiTurnInput,
  fold: TurnFold,
  prompt: { messages: ModelMessage[]; system: string },
  { run, withinWindow }: Runs
): Promise<{ result: Awaited<ReturnType<Runs['run']>>; again: boolean }> {
  const result = await run(prompt.messages, []);
  if (fold.tooLong !== true || fold.window === undefined || input.abortSignal?.aborted) {
    return { result, again: false };
  }
  fold.tooLong = false;
  input.onWindow?.(fold.window);
  return { result: await withinWindow(fold.window), again: true };
}

/**
 * A turn whose last step reached its length limit before a word or a call: the step is taken once more with
 * its tools, since it was often a call, and a turn lost again gets one short try to answer without them. A
 * step that had to speak goes to that short try at once.
 */
async function recover(
  input: AiTurnInput,
  fold: TurnFold,
  prompt: { messages: ModelMessage[]; system: string },
  { run, leftBy, deferral }: Runs,
  first: Awaited<ReturnType<Runs['run']>>
): Promise<void> {
  const isLost = () => fold.cutOff === true && !input.abortSignal?.aborted;
  if (!isLost()) return;
  const made = (await first.steps).slice(0, -1);
  let left = await leftBy(first);
  if (['none', 'hint'].includes(repeatStateOf(made, MAX_TOOL_STEPS))) {
    const note: ModelMessage = { role: 'user', content: GO_ON_NOTE };
    fold.goingOn = 'running';
    const again = await run(
      [...prompt.messages, ...left, note],
      made,
      // The step was lost to thinking: a model that always thinks is asked for less of it.
      thinksByDefault(input.model) ? { effort: 'low' } : undefined
    );
    if (!isLost()) return;
    if (fold.refusedToGoOn()) {
      fold.endCutOff();
      return;
    }
    left = [...left, ...(await leftBy(again))];
  }
  await secondTry(input, fold, prompt, left, deferral);
}

/** Run one chat turn, emitting `ai` events; resolves when the turn has ended, however it ended. */
export async function runAiTurn(input: AiTurnInput): Promise<void> {
  const fold = new TurnFold(input);
  try {
    const pages = await docsPages();
    if (pages) fold.links = new DocsLinks(pages);
    const clock = clockLine(input.now ?? new Date(), input.utcOffsetMinutes);
    const facts = [clock, input.identity].filter(Boolean).join(' ');
    const prompt = withLedger(input.messages, [facts, input.context].filter(Boolean).join('\n\n'));
    const runs = await turnRuns(input, fold, prompt);
    const first = await firstRun(input, fold, prompt, runs);
    // The steps before a refusal belong to the run that was refused, so a cut-off after it is told as one.
    if (!first.again) await recover(input, fold, prompt, runs, first.result);
    else if (fold.cutOff === true) fold.endCutOff();
    // A disconnected client does not wait for the offers: the turn ends with the stream.
    if (!input.abortSignal?.aborted) await fold.settled();
  } catch (error) {
    if (!input.abortSignal?.aborted) fold.thrown(error);
  }
}
