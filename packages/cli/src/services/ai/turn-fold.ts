/**
 * Reads the stream of one chat turn (loop.ts) and tells the page what happens, as `ai` events in arrival order:
 * text, tool calls and results, cards, approvals, usage and the end of the turn.
 */

import { AI_PROVIDER_KEY_REFUSED } from '@rediacc/shared/ai/chat-request';
import { CUT_OFF_TEXT } from '@rediacc/shared/ai/cut-off';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import {
  APICallError,
  type LanguageModel,
  NoOutputGeneratedError,
  ToolChoiceViolationError,
} from 'ai';
import {
  AI_CONTEXT_FULL,
  CONTEXT_FULL_TEXT,
  ContextFullError,
  isContextFull,
  windowIn,
} from './context-budget.js';
import type { DocsLinks } from './docs-links.js';
import {
  UNVERIFIED_CARD_ID,
  UNVERIFIED_TEXT,
  UNVERIFIED_TITLE,
  unverifiedReply,
} from './fact-guard.js';
import { decideFeedbackOffer } from './feedback-offer.js';
import { rediaccErrorEvent, rediaccUnavailableEvent } from './rediacc-provider.js';
import { RESULT_QUERY_TOOL } from './result-query.js';
import { SEARCH_TOOL } from './search/tool.js';
import { SuggestionBudget } from './suggest.js';
import { approvalResultOf, toolResultEventOf } from './tools.js';
import type { AiTurnInput } from './turn-input.js';
import { UI_TOOL_NAMES, uiEventOf } from './ui-tools.js';
import { withoutUrlSecrets } from './url-secrets.js';
import type { AiModelCall } from './usage.js';

/** D11: tool steps per turn. */
export const MAX_TOOL_STEPS = 12;

/** The `finish` reason of a turn that stopped on {@link MAX_TOOL_STEPS} with the model still calling tools. */
export const STEP_LIMIT_REASON = 'step-limit';

/** The `error` code of a failure the provider answered with an HTTP status. */
const AI_PROVIDER_ERROR = 'AI_PROVIDER_ERROR';

/** The tools that read what the executor already holds: no command runs, and none is shown. */
const HELPER_READS: ReadonlySet<string> = new Set([RESULT_QUERY_TOOL, SEARCH_TOOL]);

type StreamPart = { type: string; [key: string]: unknown };

/** Said when the provider began to answer and the answer could not be read to its end. */
const BROKE_OFF = 'The connection to the AI provider broke off during the answer.';

/** Said when the provider took the request and its answer ended before the first word. */
const NO_ANSWER = 'The AI provider ended its answer before the first word.';

/** The stream ended after some text with no last word of the provider; the SDK reports no error for it. */
class BrokeOffError extends Error {}

/** Whether an answer began and could not be read to its end: its stream just ended, or its connection broke. */
function brokeOff(error: unknown): boolean {
  if (error instanceof BrokeOffError) return true;
  if (!APICallError.isInstance(error)) return false;
  const { statusCode = 0 } = error;
  return statusCode >= 200 && statusCode < 300;
}

/** A call the provider answered with a failure; a key it did not accept has a code of its own and names the profile. */
function providerErrorEvent(
  { statusCode, message }: APICallError,
  provider: AiTurnInput['provider']
): AiEvent {
  const refusedKey = statusCode === 401 || statusCode === 403 ? provider : undefined;
  if (refusedKey?.ours) return rediaccUnavailableEvent();
  return {
    type: 'error',
    message: `The AI provider answered ${statusCode ? String(statusCode) : 'with an error'}: ${withoutUrlSecrets(message)}`,
    ...(refusedKey
      ? { code: AI_PROVIDER_KEY_REFUSED, provider: refusedKey.name }
      : { code: AI_PROVIDER_ERROR }),
  };
}

function errorEvent(error: unknown, provider: AiTurnInput['provider']): AiEvent {
  const refusal = rediaccErrorEvent(error);
  if (refusal) return refusal;
  if (isContextFull(error)) {
    return { type: 'error', message: CONTEXT_FULL_TEXT, code: AI_CONTEXT_FULL };
  }
  if (brokeOff(error)) {
    return { type: 'error', message: BROKE_OFF, code: AI_PROVIDER_ERROR };
  }
  if (NoOutputGeneratedError.isInstance(error)) {
    return { type: 'error', message: NO_ANSWER, code: AI_PROVIDER_ERROR };
  }
  if (APICallError.isInstance(error)) return providerErrorEvent(error, provider);
  return {
    type: 'error',
    message: withoutUrlSecrets(error instanceof Error ? error.message : String(error)),
  };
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
export class TurnFold {
  steps = 0;
  lastStepReason = '';
  aborted = false;
  /**
   * Whether the turn ended in an error the page was told, so no `finish` follows. Not `= false`: the linter then
   * takes it for a constant where the end of the turn reads it.
   */
  failed: boolean | undefined;
  /** Whether the provider reported an error inside the step in flight. */
  private stepFailed: boolean | undefined;
  /** Failed model calls told to `onModelCall` so far. */
  private failedCalls = 0;
  /** When the model call in flight was sent ({@link callBegins}), so its time holds the wait for the first word too. */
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
  /** The window the provider named when it refused a step for its size; that step is taken once more. */
  window: number | undefined;
  /** Whether the refused step still waits for that. */
  tooLong: boolean | undefined;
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

  /** The next model call is about to be sent. */
  callBegins(): void {
    this.callStartedAt = Date.now();
    this.input.onStation?.('call_sent');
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
        this.input.onStation?.('call_answered');
        this.stepSpoke = false;
        this.stepFailed = false;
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
        this.input.onStation?.('call_ended');
        this.finishStep(part);
        break;
      case 'finish':
        // A step refused for its size is taken once more, and that run ends the turn.
        if (this.tooLong !== true) this.finish(part);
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
    if (this.failedCalls === 0 && !(error instanceof ContextFullError)) this.modelCall('error');
    this.input.emit(errorEvent(error, this.input.provider));
  }

  /** An error inside the stream; `part`: the end of the step it broke, when that tells the tokens used. */
  private streamError(error: unknown, part?: StreamPart): void {
    // A call made in a step that allowed none is no failure: {@link release} says why the turn stopped.
    if (ToolChoiceViolationError.isInstance(error)) {
      this.calledAnyway.add(error.name);
      return;
    }
    // A request that was too long to be sent is no call.
    if (!(error instanceof ContextFullError)) this.modelCall('error', part);
    this.stepFailed = true;
    if (this.learnsWindow(error)) return;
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
    this.input.emit(errorEvent(error, this.input.provider));
  }

  /** Whether `error` tells a window nobody knew yet: then the step is not lost (loop.ts `withinWindow`). */
  private learnsWindow(error: unknown): boolean {
    if (this.input.contextTokens !== undefined || this.window !== undefined) return false;
    this.window = windowIn(error);
    this.tooLong = this.window !== undefined;
    return this.tooLong;
  }

  /** Whether the provider refused the step taken again before it began. */
  refusedToGoOn(): boolean {
    return this.goingOn === 'failed';
  }

  /** End a turn whose short try gave no end of its own: as the cut-off reply it was. */
  endCutOff(): void {
    if (this.shortTry === 'ended') return;
    this.speaks = null;
    if (this.stepSpoke !== true) this.say(CUT_OFF_TEXT);
    this.input.emit({ type: 'finish', reason: 'length' });
  }

  private finishStep(part: StreamPart): void {
    this.release();
    // The SDK ends a step that failed in its stream as well: its call was told already, and it finished nothing.
    if (this.stepFailed) return;
    // A stream that ends with no last word of the provider: half an answer, reported as no error by the SDK.
    if (part.finishReason === 'interrupted') {
      this.streamError(this.stepSpoke ? new BrokeOffError() : new NoOutputGeneratedError(), part);
      return;
    }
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
      // A warnings-only result ran to its end and reports findings, and a run that goes on has no end yet: no failure to offer a report for.
      if (event.type === 'tool_result' && !event.ok && !event.warnings && !event.running) {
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
    // The error the provider sent ends the turn: a `finish` after it made half an answer look whole.
    if (this.failed) return;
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
