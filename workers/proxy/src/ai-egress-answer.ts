/**
 * What a metered answer says for its booking (`AiEgress`, ai-egress.ts), read the same way from both
 * formats the gateway answers in: the OpenAI chat chunks and the Anthropic Messages events.
 *
 * An OpenAI answer reports its usage once, prompt tokens with the cached ones inside. A Messages stream
 * reports the prompt in `message_start`, its cached tokens beside the fresh ones, and the output so far
 * in each `message_delta`, whose counts are cumulative
 * (https://platform.claude.com/docs/en/build-with-claude/streaming, read 2026-12-23).
 *
 * This file imports nothing of the Workers runtime, not even a type: scripts/ops/ai-gateway-logs.ts reaches it through
 * ai-gateway-log.ts, and scripts/tsconfig.json checks it without the Workers types.
 */

export interface CreditTokenCounts {
  promptTokens: number;
  completionTokens: number;
  /** `usage.prompt_tokens_details.cached_tokens`: prompt tokens read from the provider's cache. */
  cacheReadTokens?: number;
  /** `usage.prompt_tokens_details.cache_write_tokens`: prompt tokens written to it. */
  cacheWriteTokens?: number;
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
  /** The stream carried an error of the provider after its 200 (https://platform.claude.com/docs/en/build-with-claude/streaming#error-events, read 2026-12-24). */
  failed: boolean;
}

export const NO_FACTS: AnswerFacts = {
  declined: false,
  started: false,
  open: false,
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

/** `facts` with what one Messages answer or stream event adds. */
function withMessagesFacts(facts: AnswerFacts, value: Record<string, unknown>): AnswerFacts {
  switch (value.type) {
    case 'message':
      return {
        usage: messagesUsage(value.usage, undefined),
        declined: value.stop_reason === 'refusal',
        started: Array.isArray(value.content) && value.content.length > 0,
        open: false,
        failed: false,
      };
    case 'message_start': {
      const usage = isRecord(value.message) ? value.message.usage : undefined;
      return { ...facts, usage: messagesUsage(usage, undefined), open: true };
    }
    case 'content_block_start':
      return { ...facts, started: true };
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
    usage,
    declined: facts.declined || choices.some((c) => c.finish_reason === 'content_filter'),
    started: facts.started || (usage?.completionTokens ?? 0) > 0 || choices.some(hasOutput),
    open: false,
    failed: facts.failed,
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

/**
 * The usage a finished call is booked with, or undefined to book its reservation in full. A call
 * declined before any output is booked with none and marked, whether or not it reported usage. A Messages
 * stream cut before its final counts is booked with the prompt it reported and its whole output cap `maxTokens`, since thinking it never
 * showed is billed too; the nightly reconcile returns what the gateway log says was not used.
 */
export function bookedUsage(
  { usage, declined, started, open }: AnswerFacts,
  maxTokens: number
): CreditTokenCounts | undefined {
  if (declined && !started) return { promptTokens: 0, completionTokens: 0, declined: true };
  return usage && open ? { ...usage, completionTokens: maxTokens } : usage;
}
