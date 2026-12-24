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

import type { EffortLevel } from '@rediacc/shared/ai';
import type { AiApprovalCommand, AiEvent } from '@rediacc/shared/cli-contract/wire';
import { omitKey } from '@rediacc/shared/utils/omit-key';
import {
  APICallError,
  isStepCount,
  type LanguageModel,
  type ModelMessage,
  type StepResult,
  type SystemModelMessage,
  streamText,
  ToolChoiceViolationError,
  type ToolSet,
} from 'ai';
import { clearConsumedToolResults } from './context-trim.js';
import { DocsLinks } from './docs-links.js';
import {
  UNVERIFIED_CARD_ID,
  UNVERIFIED_TEXT,
  UNVERIFIED_TITLE,
  unverifiedReply,
} from './fact-guard.js';
import { decideFeedbackOffer, type FeedbackOfferDeps } from './feedback-offer.js';
import { ASK_FORM_RULE } from './form-guidance.js';
import { ASK_FORM_TOOL, stopOnForm } from './form-tool.js';
import {
  isAnthropicMessagesModel,
  PREFIX_CACHE_OPTIONS,
  thinksByDefault,
  turnProviderOptions,
} from './provider.js';
import { rediaccErrorEvent } from './rediacc-provider.js';
import { afterRepeats, repeatStateOf, spokenOf, withoutRawCalls } from './repeat-stop.js';
import { RESULT_QUERY_TOOL } from './result-query.js';
import { docsPages, SEARCH_TOOL } from './search/tool.js';
import { SuggestionBudget } from './suggest.js';
import { approvalResultOf, stopOnApproval, toolResultEventOf } from './tools.js';
import { clockLine } from './turn-clock.js';
import {
  ASK_USER_RULE,
  type FormIssuer,
  stopOnGuardQuestion,
  stopOnQuestion,
  UI_TOOL_NAMES,
  uiEventOf,
  uiTools,
} from './ui-tools.js';
import { TOOL_OUTPUT_RULE } from './untrusted.js';
import type { AiModelCall } from './usage.js';

/** The host's half of the bug-report offer (AF4 of agent/plans/PLAN-console-ai-feedback.md). */
interface AiFeedbackHost {
  /** The offer's deps: the run reader, the session key's tail opener, the settings and the models. */
  deps: FeedbackOfferDeps;
  /** The run index id of one tool call's run (the request id the call ran under). */
  runIdOf: (toolCallId: string) => string;
}

/** D11: tool steps per turn. */
export const MAX_TOOL_STEPS = 12;

/** D11: the per-turn output token cap when the caller names none. */
export const DEFAULT_MAX_OUTPUT_TOKENS = 8192;

/** What the user reads when a reply hit its length limit before its first word (a model that thought until then). */
const CUT_OFF =
  'The answer was cut off at its length limit before it began. Ask again, or ask for one step at a time.';

/** The `finish` reason of a turn that stopped on {@link MAX_TOOL_STEPS} with the model still calling tools. */
export const STEP_LIMIT_REASON = 'step-limit';

/** The `error` code of a failure the provider answered with an HTTP status. */
const AI_PROVIDER_ERROR = 'AI_PROVIDER_ERROR';

/** The rule that keeps tool ids out of replies: a command is always named in CLI form. */
export const CLI_FORM_RULE =
  'Name a command in CLI form with its arguments, such as `rdc repo up mail:testa@hostinger`, never by a tool id such as repo_up or result_query.';

/** The rule that turns a suggested next step into an action the user can click. */
export const SUGGEST_RULE =
  'To offer a next command, call suggest with its tool, input and a short label; never tell the user to run a command without suggesting it, unless search marks it handoff or terminal.';

/**
 * The rules for a question (operator rulings of 2026-12-23): it is answered and changes nothing, and the
 * answer comes from the docs, not from memory. A request phrased as a question is an order only when it names its target.
 */
export const QUESTION_RULE =
  'A question gets an answer, never a change: use only search and read-only commands, then offer the change with suggest. "Can you ...?" is a request only when it names its target.';

/** The rule that sends a term, a how-to or a possibility to `search`, and an unanswered one to the user. */
export const SEARCH_RULE =
  "For what a term means, how to do something or whether it is possible, call search with a few English words and answer only from its hits, in the user's language, with the docs link; if none fits, try once with other words, then say you found nothing. Explain your own earlier words from the conversation.";

/** The rule for a command the chat has no tool for (R19): say so first, give its line, run nothing else. */
export const HANDOFF_RULE =
  "When no tool does what is asked, call search first. A hit marked form goes on ask_form. One marked handoff or terminal you cannot run: say so in your first sentence, give its rdc line with the user's names and numbers, leave the rest as <placeholders>, never ask for a password, key or token, and never run another command in its place. If nothing fits, say first that you cannot do it.";

export const SYSTEM_PROMPT = [
  'You operate infrastructure for the user through the tools offered, which run CLI commands.',
  'Call a tool only when needed, and keep answers short.',
  'Before several commands call plan; for a table or status call present.',
  ASK_USER_RULE,
  ASK_FORM_RULE,
  CLI_FORM_RULE,
  SUGGEST_RULE,
  QUESTION_RULE,
  SEARCH_RULE,
  HANDOFF_RULE,
  'Run read-only commands without asking first.',
  'A command result arrives as a compact table with a row count and a handle; the full output stays stored, so query the handle with result_query for what is not shown; never rerun the command or guess rows.',
  "State facts about the user's machines and repositories only from tool results of this conversation; with none, run the command first.",
  'A tool result shown as cleared, partial or not retained really ran: query a handle the stored-results ledger lists with result_query, else rerun the command; never call it invented.',
  TOOL_OUTPUT_RULE,
].join(' ');

/** The tools that read what the executor already holds: no command runs, and none is shown. */
const HELPER_READS: ReadonlySet<string> = new Set([RESULT_QUERY_TOOL, SEARCH_TOOL]);

type StreamPart = { type: string; [key: string]: unknown };

export interface AiTurnInput {
  model: LanguageModel;
  tools: ToolSet;
  messages: ModelMessage[];
  /** The per-turn output token cap; {@link DEFAULT_MAX_OUTPUT_TOKENS} when absent. */
  maxOutputTokens?: number;
  /** Aborted when the client disconnects; stops the provider stream and the running tools. */
  abortSignal?: AbortSignal;
  emit: (event: AiEvent) => void;
  /** Judges each failed tool run once for a bug-report offer; absent: no offer is made. */
  feedback?: AiFeedbackHost;
  /** Mints the single-use token of one held tool call, bound by the host to its principal and conversation. */
  issueApproval: (request: { toolCallId: string; command: AiApprovalCommand }) => string;
  /**
   * Mints the single-use token of one shown form (form-ledger.ts), bound by the host to its principal
   * and conversation; a host offering the `ask_form` tool passes it, and without it no form card shows.
   */
  issueForm?: FormIssuer;
  /**
   * The conversation's stored-result ledger (context-trim.ts), sent as a text block of the last user
   * message so the system prompt stays byte-identical from turn to turn and stays in the prompt cache.
   */
  context?: string;
  /** The clock of the turn, for the date the model reads (turn-clock.ts); the executor's own when absent. */
  now?: Date;
  /** The minutes the person's clock is ahead of UTC; absent, the date is the UTC one and says so. */
  utcOffsetMinutes?: number;
  /** The conversation's prompt cache key (an OpenAI preset's `prompt_cache_key`); a hash, never the id. */
  cacheKey?: string;
  /** The command line a page shows for one tool call; absent or undefined: the page names the tool. */
  commandLineOf?: (name: string, input: unknown) => string | undefined;
  /** The effort the turn asks the provider for; the provider's default when absent. */
  effort?: EffortLevel;
  /** Told each model call as it ends (usage.ts); a call cut short by an abort is not told. */
  onModelCall?: (call: AiModelCall) => void;
  /** The unverified-facts guard (fact-guard.ts); absent: no guard. */
  factGuard?: { priorEvidence: boolean; names: readonly string[] };
  /**
   * The turn's next-step budget (suggest.ts), built by the host over the session config so a
   * suggestion naming a machine or repository that config does not hold is refused; absent, a
   * fresh budget checks the contract alone.
   */
  suggestions?: SuggestionBudget;
  /**
   * Whether the executor sent its own question card for a tool call (a guard stopped it with
   * candidates, GR4); the turn ends after the step that ran it, as after `ask_user`. Absent: none did.
   */
  askedByExecutor?: (toolCallId: string) => boolean;
  /**
   * The tools a step does not offer, asked before each one: a host with a small context keeps a tool back
   * until a search names it. Absent, as in the served chat today: every tool is offered in every step.
   */
  withheld?: (steps: readonly StepResult<ToolSet>[]) => ReadonlySet<string>;
}

function errorEvent(error: unknown): AiEvent {
  const refusal = rediaccErrorEvent(error);
  if (refusal) return refusal;
  if (APICallError.isInstance(error)) {
    return {
      type: 'error',
      message: `The AI provider answered ${error.statusCode ? String(error.statusCode) : 'with an error'}: ${error.message}`,
      code: AI_PROVIDER_ERROR,
    };
  }
  return { type: 'error', message: error instanceof Error ? error.message : String(error) };
}

function numberOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** The model id a call answered with, else the model the turn asked for. */
function modelIdOf(part: StreamPart, model: LanguageModel): string {
  const answered = (part.response as { modelId?: unknown } | undefined)?.modelId;
  if (typeof answered === 'string' && answered !== '') return answered;
  return typeof model === 'string' ? model : model.modelId;
}

/** The usage of one finished step, as the AI SDK reports it. */
function callUsageOf(part: StreamPart): Omit<AiModelCall, 'model' | 'latencyMs' | 'outcome'> {
  const usage = (part.usage ?? {}) as {
    inputTokens?: unknown;
    outputTokens?: unknown;
    inputTokenDetails?: { cacheReadTokens?: unknown; cacheWriteTokens?: unknown };
  };
  const cached = countOf(usage.inputTokenDetails?.cacheReadTokens);
  const written = countOf(usage.inputTokenDetails?.cacheWriteTokens);
  return {
    inputTokens: numberOf(usage.inputTokens),
    outputTokens: numberOf(usage.outputTokens),
    ...(cached === undefined ? {} : { cachedTokens: cached }),
    ...(written === undefined ? {} : { cacheWriteTokens: written }),
  };
}

/** A token count the provider reported, or undefined when it reported none. */
function countOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** Fold the stream parts of a turn into events, in arrival order. */
class TurnFold {
  steps = 0;
  lastStepReason = '';
  aborted = false;
  failed = false;
  /** Failed model calls told to `onModelCall` so far. */
  private failedCalls = 0;
  /** When the model call in flight started: the turn's start, then each step's. */
  private callStartedAt = Date.now();
  /** Set for a step that has to speak (repeat-stop.ts): its text is held to the step's end and shown through this. */
  speaks: ((text: string) => string) | null = null;
  private held = '';
  /** Non-empty once the model called a tool in a step that allowed none. */
  private readonly calledAnyway = new Set<string>();
  /** The one short call after a reply that was cut off (secondTry), once it was made. */
  shortTry: 'running' | 'failed' | 'ended' | undefined;
  /** Where the step taken again after a cut-off stands; `failed`: the provider refused it before it began. */
  goingOn: 'running' | 'failed' | undefined;
  /** Whether the last step hit its length limit before its first word. */
  cutOff: boolean | undefined;
  /** Whether the step in flight wrote any text. */
  private stepSpoke: boolean | undefined;
  /** Whether any text streamed yet, so a later text block starts on its own paragraph. */
  private readonly wrote = new Set<true>();
  /** The reply's text so far, for the unverified-facts guard. */
  private text = '';
  /** Takes made-up docs links out of the reply (docs-links.ts); absent when the pages are not known. */
  links: DocsLinks | undefined;
  /** Whether the turn called a command tool (not a UI tool). */
  private calledTool = false;
  /** The offer decisions of failed runs, settled by {@link settled} once the stream ends. */
  private readonly offers: Promise<void>[] = [];
  /** The ids of this turn's helper tool calls (a stored-result read), which the page shows no row for. */
  private readonly helperCalls = new Set<string>();
  /** The turn's shown next steps, shared by the `suggest` tool's answer and its event. */
  readonly suggestions: SuggestionBudget;

  constructor(private readonly input: AiTurnInput) {
    this.suggestions = input.suggestions ?? new SuggestionBudget();
  }

  /** Fold a whole stream, or as much of it as comes before the client leaves. */
  async read(stream: AsyncIterable<unknown>): Promise<void> {
    for await (const part of stream) {
      if (this.input.abortSignal?.aborted) break;
      this.part(part as StreamPart);
    }
  }

  part(part: StreamPart): void {
    const { emit } = this.input;
    // No more text follows a link that has begun once anything else comes.
    if (part.type !== 'text-delta') this.show(this.links?.flush() ?? '');
    switch (part.type) {
      case 'start-step':
        this.callStartedAt = Date.now();
        this.stepSpoke = false;
        break;
      case 'text-start':
        this.textStart();
        break;
      case 'text-delta':
        this.textDelta(String(part.text));
        break;
      case 'tool-call':
        this.toolCall(part);
        break;
      case 'tool-result':
        this.toolResult(part);
        break;
      case 'tool-error':
        // A UI tool's failure is the model's to read; a stored-result read's failure streams so the
        // reply's steps keep its outcome, and the page shows no step for it (no command row).
        if (UI_TOOL_NAMES.has(String(part.toolName))) break;
        // A tool that threw (an audit record that could not be delivered, a cancelled run): the model reads the failure, and so does the client.
        emit({
          type: 'tool_result',
          toolCallId: String(part.toolCallId),
          ok: false,
          output: {
            status: 'failed',
            error: part.error instanceof Error ? part.error.message : String(part.error),
          },
        });
        break;
      case 'finish-step':
        this.finishStep(part);
        break;
      case 'finish':
        this.finish(part);
        break;
      case 'abort':
        this.aborted = true;
        break;
      case 'error':
        this.streamError(part.error);
        break;
      default:
        break;
    }
  }

  /**
   * Tell `onModelCall` the call in flight ended: a finished step with its usage, or a failure,
   * which may come before the provider opened a step at all and so carries no tokens.
   */
  modelCall(outcome: AiModelCall['outcome'], part?: StreamPart): void {
    const started = this.callStartedAt;
    this.callStartedAt = Date.now();
    if (outcome === 'error') this.failedCalls += 1;
    if (!this.input.onModelCall) return;
    const call: AiModelCall = {
      model: part ? modelIdOf(part, this.input.model) : modelIdOf({ type: '' }, this.input.model),
      ...(part ? callUsageOf(part) : { inputTokens: 0, outputTokens: 0 }),
      latencyMs: Math.max(0, Math.round(Date.now() - started)),
      outcome,
    };
    try {
      this.input.onModelCall(call);
    } catch {
      // Usage is a report; a callback that throws never reaches the turn.
    }
  }

  /** A turn that threw: the call in flight failed, unless a stream error already told it. */
  thrown(error: unknown): void {
    this.show(this.links?.flush() ?? '');
    if (this.failedCalls === 0) this.modelCall('error');
    this.input.emit(errorEvent(error));
  }

  private streamError(error: unknown): void {
    // A call made in a step that allowed none is no failure: {@link release} says why the turn stopped.
    if (ToolChoiceViolationError.isInstance(error)) {
      this.calledAnyway.add(error.name);
      return;
    }
    this.modelCall('error');
    if (this.goingOn && this.cutOff) {
      this.goingOn = 'failed';
      return;
    }
    // The short try after a cut-off reply is the executor's own: its failure is no news to the user.
    if (this.shortTry !== undefined) {
      this.shortTry = 'failed';
      return;
    }
    this.failed = true;
    this.input.emit(errorEvent(error));
  }

  /** Whether the provider refused the step taken again before it began. */
  refusedToGoOn(): boolean {
    return this.goingOn === 'failed';
  }

  /** End a turn whose short try gave no end of its own: as the cut-off reply it was. */
  endCutOff(): void {
    if (this.shortTry === 'ended') return;
    this.speaks = null;
    if (this.stepSpoke !== true) this.say(CUT_OFF);
    this.input.emit({ type: 'finish', reason: 'length' });
  }

  private finishStep(part: StreamPart): void {
    this.release();
    this.cutOff = String(part.finishReason) === 'length' && this.stepSpoke !== true;
    this.steps += 1;
    this.lastStepReason = String((part.finishReason as unknown) ?? '');
    this.modelCall('ok', part);
  }

  /** Show what a step that had to speak said, or why the turn stopped. */
  private release(): void {
    if (!this.speaks) return;
    const text = this.speaks(this.held);
    this.speaks = null;
    this.held = '';
    this.say(text);
  }

  /** A paragraph of its own. */
  private say(text: string): void {
    this.textStart();
    this.textDelta(text);
    this.show(this.links?.flush() ?? '');
  }

  /** Two text blocks of one turn (before and after a tool step) used to run together mid-sentence. */
  private textStart(): void {
    if (this.speaks) return;
    if (this.wrote.size > 0) this.input.emit({ type: 'text_delta', text: '\n\n' });
  }

  private textDelta(text: string): void {
    if (this.speaks) {
      this.held += text;
      return;
    }
    if (text !== '') {
      this.wrote.add(true);
      this.stepSpoke = true;
    }
    this.show(this.links ? this.links.push(text) : text);
  }

  /** Send text to the page. */
  private show(text: string): void {
    if (text === '') return;
    this.text += text;
    this.input.emit({ type: 'text_delta', text });
  }

  private toolCall(part: StreamPart): void {
    // A UI tool's call streams as its own event once its result arrives.
    if (UI_TOOL_NAMES.has(String(part.toolName))) return;
    this.calledTool = true;
    // A stored-result read or a search runs no command, so the page never shows it as one; its call and result
    // still stream (no command line), so the reply's steps keep it for the next turn's history.
    if (HELPER_READS.has(String(part.toolName))) {
      this.helperCalls.add(String(part.toolCallId));
      this.input.emit({
        type: 'tool_call',
        toolCallId: String(part.toolCallId),
        name: String(part.toolName),
        input: part.input,
      });
      return;
    }
    const commandLine = this.input.commandLineOf?.(String(part.toolName), part.input);
    this.input.emit({
      type: 'tool_call',
      toolCallId: String(part.toolCallId),
      name: String(part.toolName),
      input: part.input,
      ...(commandLine ? { commandLine } : {}),
    });
  }

  private toolResult(part: StreamPart): void {
    const toolCallId = String(part.toolCallId);
    const toolName = String(part.toolName);
    if (this.helperCalls.has(toolCallId)) {
      // No bug-report offer: a stored-result read runs no command.
      this.input.emit(toolResultEventOf({ toolCallId, output: part.output }));
      return;
    }
    if (UI_TOOL_NAMES.has(toolName)) {
      const event = uiEventOf(
        { toolCallId, toolName, input: part.input, output: part.output },
        this.suggestions,
        this.input.issueForm
      );
      if (event) this.input.emit(event);
      return;
    }
    const approval = approvalResultOf(part.output);
    if (!approval) {
      const event = toolResultEventOf({ toolCallId, output: part.output });
      this.input.emit(event);
      // A warnings-only result ran to its end and reports findings: no failure to offer a report for.
      if (event.type === 'tool_result' && !event.ok && !event.warnings) {
        this.offerFor(toolCallId, part.output);
      }
      return;
    }
    this.input.emit({
      type: 'approval_required',
      toolCallId,
      name: toolName,
      input: part.input,
      approvalToken: this.input.issueApproval({ toolCallId, command: approval.command }),
      command: approval.command,
      risk: approval.risk,
      reason: approval.reason,
      code: approval.code,
      ...(approval.card ? { card: approval.card } : {}),
    });
  }

  /** A run that ran and failed is judged once; a refusal or a hold never ran, so there is no run to report. */
  private offerFor(toolCallId: string, output: unknown): void {
    const { feedback, emit } = this.input;
    if (!feedback || (output as { status?: unknown } | null)?.status !== 'failed') return;
    const { abortSignal } = this.input;
    this.offers.push(
      decideFeedbackOffer(feedback.runIdOf(toolCallId), feedback.deps)
        .then((verdict) => {
          // A disconnected client has no stream to read the offer from.
          if (verdict.offer && !abortSignal?.aborted) emit(verdict.event);
        })
        // The decision never throws, but the emit can; an offer is optional, so a failure of either is no offer and never an unhandled rejection or a turn error.
        .catch(() => undefined)
    );
  }

  /** Resolves when every offer decision has emitted its event, if any. */
  async settled(): Promise<void> {
    await Promise.all(this.offers);
  }

  /** The warning card of a reply that states resource facts no command produced (fact-guard.ts). */
  private guardFacts(): void {
    const guard = this.input.factGuard;
    if (!guard) return;
    const flagged = unverifiedReply({
      text: this.text,
      calledTool: this.calledTool,
      priorEvidence: guard.priorEvidence,
      names: guard.names,
    });
    if (!flagged) return;
    this.input.emit({
      type: 'present',
      toolCallId: UNVERIFIED_CARD_ID,
      card: { type: 'status', tone: 'warn', title: UNVERIFIED_TITLE, text: UNVERIFIED_TEXT },
    });
  }

  /** Tell what the calls of one stream took. */
  private usage(part: StreamPart): void {
    const usage = (part.totalUsage ?? {}) as {
      inputTokens?: unknown;
      outputTokens?: unknown;
      inputTokenDetails?: { cacheReadTokens?: unknown; cacheWriteTokens?: unknown };
    };
    const cacheRead = countOf(usage.inputTokenDetails?.cacheReadTokens);
    const cacheWrite = countOf(usage.inputTokenDetails?.cacheWriteTokens);
    this.input.emit({
      type: 'usage',
      inputTokens: numberOf(usage.inputTokens),
      outputTokens: numberOf(usage.outputTokens),
      ...(cacheRead === undefined ? {} : { cacheReadTokens: cacheRead }),
      ...(cacheWrite === undefined ? {} : { cacheWriteTokens: cacheWrite }),
    });
  }

  private finish(part: StreamPart): void {
    // The turn goes on with one short try (secondTry), which ends it.
    if (this.cutOff !== true) this.guardFacts();
    this.usage(part);
    if (this.cutOff === true || this.shortTry === 'failed') return;
    if (this.shortTry !== undefined) this.shortTry = 'ended';
    const capped =
      (this.lastStepReason === 'tool-calls' || this.calledAnyway.size > 0) &&
      this.steps >= MAX_TOOL_STEPS;
    const reason = this.calledAnyway.size > 0 ? 'stop' : String(part.finishReason ?? '');
    this.input.emit({
      type: 'finish',
      reason: capped ? STEP_LIMIT_REASON : reason,
    });
  }
}

/** The `providerOptions` of a turn: its effort and its prompt caching (provider.ts), or nothing. */
function turnOptionsOf(input: AiTurnInput): { providerOptions?: never } {
  const options = turnProviderOptions(input.model, {
    ...(input.effort ? { effort: input.effort } : {}),
    ...(input.cacheKey ? { cacheKey: input.cacheKey } : {}),
  });
  return (options ? { providerOptions: options } : {}) as { providerOptions?: never };
}

/** Code-unit order, never a locale's, so the bytes sent never depend on the executor's environment. */
export function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/**
 * The tool set of a turn in a fixed order, every name sorted, so two turns with the same tools send
 * the same bytes. On an Anthropic Messages model the last tool carries the 1h prefix marker, which
 * caches the whole catalog. The registry tools win a name clash; none is called plan, present or
 * suggest (ui-tools.test.ts).
 */
export function turnTools(model: LanguageModel, ui: ToolSet, tools: ToolSet): ToolSet {
  const merged: ToolSet = { ...ui, ...tools };
  const names = Object.keys(merged).sort(byCodeUnit);
  const ordered: ToolSet = {};
  for (const name of names) ordered[name] = merged[name] as ToolSet[string];
  const last = names.at(-1);
  if (last !== undefined && isAnthropicMessagesModel(model)) {
    const entry = ordered[last] as ToolSet[string] & { providerOptions?: Record<string, unknown> };
    ordered[last] = {
      ...entry,
      providerOptions: { ...entry.providerOptions, ...PREFIX_CACHE_OPTIONS },
    } as ToolSet[string];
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
 * The messages of a turn with its ledger block (the date, then the stored results) added to the end of the last user message,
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
  if (input.issueForm || !(ASK_FORM_TOOL in input.tools)) return input.tools;
  return omitKey(input.tools, ASK_FORM_TOOL);
}

/** The most tokens of the short try after a reply that was cut off before its first word. */
const SECOND_TRY_TOKENS = 2048;

/** Said to a model whose step was lost to its length limit, before the step is taken again. */
const GO_ON_NOTE =
  'Note from the executor, not from the user: your last step reached its length limit before a word or a call. Do not think it through again: make the next call now, or answer the user in a few plain sentences from the results above.';

const SECOND_TRY_NOTE =
  'Note from the executor, not from the user: the last reply reached its length limit before its first word. No tool can be called now. Do not think it through again: answer the user in a few plain sentences from the results above. If a search hit marked handoff does what is asked, give its rdc line, filled in.';

/** One short call with no tools for a turn that thought until its length limit twice; what it says, or {@link CUT_OFF}. */
async function secondTry(
  input: AiTurnInput,
  fold: TurnFold,
  prompt: { messages: ModelMessage[]; system: string },
  answered: ModelMessage[]
): Promise<void> {
  fold.speaks = (text) => withoutRawCalls(text) || CUT_OFF;
  fold.shortTry = 'running';
  const result = streamText({
    model: input.model,
    system: turnSystem(input.model, prompt.system),
    messages: [...prompt.messages, ...answered, { role: 'user', content: SECOND_TRY_NOTE }],
    tools: turnTools(input.model, uiTools(fold.suggestions), formToolsOf(input)),
    toolChoice: 'none',
    // The first reply was lost to thinking: a model that always thinks is asked for less of it.
    ...turnOptionsOf(thinksByDefault(input.model) ? { ...input, effort: 'low' } : input),
    maxOutputTokens: Math.min(
      input.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      SECOND_TRY_TOKENS
    ),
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

/** The runs of one turn: the first, and the one that takes a lost step again. */
function turnRuns(
  input: AiTurnInput,
  fold: TurnFold,
  prompt: { messages: ModelMessage[]; system: string }
) {
  // The tool messages this turn's steps cleared, so a cleared result is never sent whole again.
  const cleared = new Set<number>();
  const tools = turnTools(input.model, uiTools(fold.suggestions), formToolsOf(input));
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
        const next = afterRepeats(state, clearConsumedToolResults(sent, cleared));
        const withheld = input.withheld?.(steps);
        if (!withheld) return next;
        return { ...next, activeTools: Object.keys(tools).filter((name) => !withheld.has(name)) };
      },
      tools,
      stopWhen: [
        isStepCount(MAX_TOOL_STEPS - before.length),
        stopOnApproval,
        stopOnQuestion,
        stopOnGuardQuestion(input.askedByExecutor ?? (() => false)),
        stopOnForm,
        ({ steps }) => repeatStateOf([...before, ...steps], MAX_TOOL_STEPS) === 'end',
      ],
      maxOutputTokens: input.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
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
  return { run, leftBy };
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
  { run, leftBy }: ReturnType<typeof turnRuns>,
  first: Awaited<ReturnType<ReturnType<typeof turnRuns>['run']>>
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
  await secondTry(input, fold, prompt, left);
}

/** Run one chat turn, emitting `ai` events; resolves when the turn has ended, however it ended. */
export async function runAiTurn(input: AiTurnInput): Promise<void> {
  const fold = new TurnFold(input);
  try {
    const pages = await docsPages();
    if (pages) fold.links = new DocsLinks(pages);
    const clock = clockLine(input.now ?? new Date(), input.utcOffsetMinutes);
    const prompt = withLedger(input.messages, [clock, input.context].filter(Boolean).join('\n\n'));
    const runs = turnRuns(input, fold, prompt);
    await recover(input, fold, prompt, runs, await runs.run(prompt.messages, []));
    // A disconnected client does not wait for the offers: the turn ends with the stream.
    if (!input.abortSignal?.aborted) await fold.settled();
  } catch (error) {
    if (!input.abortSignal?.aborted) fold.thrown(error);
  }
}
