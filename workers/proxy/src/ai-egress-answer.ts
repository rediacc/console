/**
 * What a metered answer says for its booking (`AiEgress`, ai-egress.ts), read the same way from both
 * formats the gateway answers in: the OpenAI chat chunks and the Anthropic Messages events.
 *
 * An OpenAI answer reports its usage once, prompt tokens with the cached ones inside. A Messages stream
 * reports the prompt in `message_start`, its cached tokens beside the fresh ones, and the output so far
 * in each `message_delta`, whose counts are cumulative
 * (https://platform.claude.com/docs/en/build-with-claude/streaming, read 2026-12-23).
 *
 * This file reaches nothing of the Workers runtime, not even a type: scripts/ops/ai-gateway-logs.ts reaches it through
 * ai-gateway-log.ts, and scripts/tsconfig.json checks it without the Workers types.
 */

import { estimateInputTokens } from '../../../packages/shared/src/ai-credits/reserve-math.js';

export interface CreditTokenCounts {
  promptTokens: number;
  completionTokens: number;
  /** `usage.prompt_tokens_details.cached_tokens`: prompt tokens read from the provider's cache. */
  cacheReadTokens?: number;
  /** `usage.prompt_tokens_details.cache_write_tokens`: prompt tokens written to it. */
  cacheWriteTokens?: number;
  /**
   * The answer ended before its final counts, so the output is ours to say. Its reader left: `counted` by what had
   * streamed and the margin, or `capped` at the whole output cap, since the answer had thought and nothing said how much.
   * Or it broke off on its own: `broken`, by what had streamed and nothing more, or `broken-capped` at the cap after such
   * thinking. The night reads it from the booking (ai-reconcile.service.ts), and nobody can add it to a row later.
   */
  stopped?: 'counted' | 'capped' | 'broken' | 'broken-capped';
  /** The model declined the call before any output: nothing is charged, and the ledger counts it. */
  declined?: boolean;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface AnswerFacts {
  usage?: CreditTokenCounts | undefined;
  /** The provider's safety check ended the answer. */
  declined: boolean;
  /** The answer held something: a content block of a Messages answer, or text, a tool call or output tokens of an OpenAI one. */
  started: boolean;
  /** A Messages stream whose final counts have not come: its output is not known yet. */
  open: boolean;
  /** Bytes of text and tool input a Messages stream has brought. */
  written: number;
  /** Tokens of thinking by the provider's own estimates (https://platform.claude.com/docs/en/build-with-claude/thinking/reference/blocks#showing-progress, read 2026-12-25). */
  thinkingTokens: number;
  /** The block now streaming is thinking that no estimate has measured. */
  blind: boolean;
  /** A block before it was. */
  wasBlind: boolean;
  /** The stream carried an error of the provider after its 200 (https://platform.claude.com/docs/en/build-with-claude/streaming#error-events, read 2026-12-24). */
  failed: boolean;
}

export const NO_FACTS: AnswerFacts = {
  declined: false,
  started: false,
  open: false,
  written: 0,
  thinkingTokens: 0,
  blind: false,
  wasBlind: false,
  failed: false,
};

/** A whole, non-negative token count, or undefined for anything else; the ledger prices only such counts. */
function countOf(value: unknown): number | undefined {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : undefined;
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/** The usage of an OpenAI answer or chunk, or undefined when it reports none. */
function openAiUsage(value: Record<string, unknown>): CreditTokenCounts | undefined {
  if (!isRecord(value.usage)) return undefined;
  const { prompt_tokens: promptTokens, completion_tokens: completionTokens } = value.usage;
  if (!isCount(promptTokens) || !isCount(completionTokens)) return undefined;
  const details = isRecord(value.usage.prompt_tokens_details)
    ? value.usage.prompt_tokens_details
    : {};
  const cacheRead = countOf(details.cached_tokens);
  const cacheWrite = countOf(details.cache_write_tokens);
  return {
    promptTokens,
    completionTokens,
    ...(cacheRead === undefined ? {} : { cacheReadTokens: cacheRead }),
    ...(cacheWrite === undefined ? {} : { cacheWriteTokens: cacheWrite }),
  };
}

/** `before` with the counts a Messages `usage` object names; a count it leaves out keeps its value. */
function messagesUsage(
  usage: unknown,
  before: CreditTokenCounts | undefined
): CreditTokenCounts | undefined {
  if (!isRecord(usage)) return before;
  const read = countOf(usage.cache_read_input_tokens) ?? before?.cacheReadTokens ?? 0;
  const write = countOf(usage.cache_creation_input_tokens) ?? before?.cacheWriteTokens ?? 0;
  const freshBefore =
    before && before.promptTokens - (before.cacheReadTokens ?? 0) - (before.cacheWriteTokens ?? 0);
  const fresh = countOf(usage.input_tokens) ?? freshBefore;
  const output = countOf(usage.output_tokens) ?? before?.completionTokens;
  if (fresh === undefined || output === undefined) return before;
  return {
    promptTokens: fresh + read + write,
    completionTokens: output,
    cacheReadTokens: read,
    cacheWriteTokens: write,
  };
}

const bytesOf = (value: unknown): number =>
  typeof value === 'string' ? new TextEncoder().encode(value).byteLength : 0;

/** `facts` with the start of a content block. */
function withBlock(facts: AnswerFacts, block: unknown): AnswerFacts {
  const type = isRecord(block) ? block.type : undefined;
  return {
    ...facts,
    started: true,
    written: facts.written + (isRecord(block) ? bytesOf(block.text) : 0),
    blind: type === 'thinking' || type === 'redacted_thinking',
    wasBlind: facts.wasBlind || facts.blind,
  };
}

/** `facts` with what one part of a content block adds to the output streamed so far. */
function withDelta(facts: AnswerFacts, delta: unknown): AnswerFacts {
  if (!isRecord(delta)) return facts;
  const estimate = countOf(delta.estimated_tokens);
  return {
    ...facts,
    written: facts.written + bytesOf(delta.text) + bytesOf(delta.partial_json),
    // Each estimate counts the tokens since the one before it.
    thinkingTokens: facts.thinkingTokens + (estimate ?? 0),
    // Thinking whose block we did not see open is thinking all the same.
    blind: (facts.blind || (delta.type === 'thinking_delta' && !facts.thinkingTokens)) && !estimate,
  };
}

/** `facts` with what one Messages answer or stream event adds. */
function withMessagesFacts(facts: AnswerFacts, value: Record<string, unknown>): AnswerFacts {
  switch (value.type) {
    case 'message':
      return {
        ...NO_FACTS,
        usage: messagesUsage(value.usage, undefined),
        declined: value.stop_reason === 'refusal',
        started: Array.isArray(value.content) && value.content.length > 0,
      };
    case 'message_start': {
      const usage = isRecord(value.message) ? value.message.usage : undefined;
      return { ...facts, usage: messagesUsage(usage, undefined), open: true };
    }
    case 'content_block_start':
      return withBlock(facts, value.content_block);
    case 'content_block_delta':
      return withDelta(facts, value.delta);
    case 'message_delta':
      return {
        ...facts,
        usage: messagesUsage(value.usage, facts.usage),
        declined:
          facts.declined || (isRecord(value.delta) && value.delta.stop_reason === 'refusal'),
        open: facts.open && !isRecord(value.usage),
      };
    case 'error':
      return { ...facts, failed: true };
    default:
      return facts;
  }
}

/** Whether a choice of an OpenAI answer or chunk holds text, reasoning, the model's own refusal or a tool call. */
function hasOutput(choice: Record<string, unknown>): boolean {
  const said = [choice.delta, choice.message].find(isRecord) ?? {};
  return [said.content, said.reasoning, said.reasoning_content, said.refusal, said.tool_calls].some(
    (part) => (typeof part === 'string' || Array.isArray(part)) && part.length > 0
  );
}

/** `facts` with what `value` (an answer or one chunk of it) adds; the last usage reported wins. */
export function withFacts(facts: AnswerFacts, value: unknown): AnswerFacts {
  if (!isRecord(value)) return facts;
  if (typeof value.type === 'string') return withMessagesFacts(facts, value);
  const usage = openAiUsage(value) ?? facts.usage;
  const choices = (Array.isArray(value.choices) ? value.choices : []).filter(isRecord);
  return {
    ...facts,
    usage,
    declined: facts.declined || choices.some((c) => c.finish_reason === 'content_filter'),
    started: facts.started || (usage?.completionTokens ?? 0) > 0 || choices.some(hasOutput),
    open: false,
  };
}

/** `facts` with what the `data:` lines of an event stream add. */
export function streamFacts(lines: string[], facts: AnswerFacts): AnswerFacts {
  let found = facts;
  for (const line of lines) {
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (data === '' || data === '[DONE]') continue;
    try {
      found = withFacts(found, JSON.parse(data));
    } catch {
      // A partial or non-JSON line carries nothing.
    }
  }
  return found;
}

/** Whether the answer had thought and the provider has not said how much. */
export const unmeasuredThinking = (facts: AnswerFacts): boolean => facts.blind || facts.wasBlind;

/** Tokens the provider may have made between the last part that arrived and the cut: a second or two of an answer. Chosen, not measured. */
export const CUT_MARGIN_TOKENS = 100;

/**
 * The output tokens of a Messages stream that ended before its final counts: the bytes of its text and tool input at
 * the careful rate a request is counted at, its thinking by the provider's estimates, and `CUT_MARGIN_TOKENS`. Never
 * fewer than it reported, and never more than its cap.
 *
 * Thinking without an estimate books the whole cap: Sonnet 5.6 shows none of it or a summary, and all of it is billed. The signature
 * of the block holds "the full thinking, encrypted"
 * (https://platform.claude.com/docs/en/build-with-claude/thinking/reference/blocks, read 2026-12-25), but no page says
 * how its length goes with the tokens, so it is no measure.
 *
 * An answer that broke off (`broke`) is booked without the margin. The cap for thinking nobody measured holds for it too: that no
 * reader can make a connection break is not known, and the text that was read by then says nothing of the thinking.
 */
function streamedTokens(facts: AnswerFacts, maxTokens: number, broke: boolean): number {
  if (unmeasuredThinking(facts)) return maxTokens;
  const margin = broke ? 0 : CUT_MARGIN_TOKENS;
  const streamed = estimateInputTokens(facts.written) + facts.thinkingTokens + margin;
  return Math.min(maxTokens, Math.max(streamed, facts.usage?.completionTokens ?? 0));
}

/**
 * The usage a finished call is booked with, or undefined to book its reservation in full. A call
 * declined before any output is booked with none and marked, whether or not it reported usage. A Messages
 * stream cut before its final counts is booked with the prompt it reported and the output it had streamed (`streamedTokens`);
 * the nightly reconcile returns what the gateway log says was not used, and takes nothing more.
 */
export function bookedUsage(
  facts: AnswerFacts,
  maxTokens: number,
  broke = false
): CreditTokenCounts | undefined {
  const { usage, declined, started, open } = facts;
  if (declined && !started) return { promptTokens: 0, completionTokens: 0, declined: true };
  // Every call has a prompt, so a usage without one says nothing.
  if (!usage || usage.promptTokens === 0) return undefined;
  return open ? { ...usage, completionTokens: streamedTokens(facts, maxTokens, broke) } : usage;
}
