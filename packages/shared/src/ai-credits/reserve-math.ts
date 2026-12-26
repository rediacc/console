/**
 * Credit arithmetic of reserve and commit (agent/plans/PLAN-console-ai-credits.md D5).
 *
 * `worstCaseCredits` is what a reservation holds before the call: the input
 * tokens estimated from the request body at one token per 1.9 bytes, a tool
 * definition at one per 2.5, plus the
 * clamped `max_tokens` as if all of it were produced. `actualCredits` is what
 * commit charges from the stream's final usage chunk. Both round up to a whole
 * credit, so a call never costs a fraction the ledger cannot hold, and the
 * worst case is never below the actual charge for usage within the estimate.
 */

import type { AiPriceRow } from './price-table.js';

/** Hard ceiling on `max_tokens` for any call through the Rediacc tier. */
export const MAX_TOKENS_CLAMP = 8192;

/**
 * Bytes of text counted as one token in the worst case. Measured on one text in twelve languages (Anthropic's token counting
 * endpoint, Claude Sonnet 5.6, 2026-12-25): English 3.02, French 2.41, Chinese 2.38, Turkish and Estonian 2.01, German 1.98.
 */
const BYTES_PER_INPUT_TOKEN = 1.9;

/**
 * Bytes of a tool definition counted as one input token. It is always English and JSON, so its rate is known
 * better than that of a text in any language: 2.75 bytes each over all 103 tools of the chat, 2.52 for the densest
 * command (Anthropic's token counting endpoint, Claude Sonnet 5.6, 2026-12-25).
 */
const BYTES_PER_TOOL_TOKEN = 2.5;

/** Tokens a request with tools takes beside their definitions: 285 measured, and room for the chat's few densest tools. */
const TOOL_LIST_TOKENS = 450;

/**
 * The usage a provider reported. `promptTokens` counts every input token, as an OpenAI-compatible
 * endpoint reports it; the prompt cache reads and writes among them are priced at their own rates.
 */
export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

function requireCount(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite number of at least 0, got ${value}`);
  }
}

/** Input tokens estimated from the request body length in bytes, `toolBytes` of them tool definitions. */
export function estimateInputTokens(bodyBytes: number, toolBytes = 0): number {
  requireCount(bodyBytes, 'bodyBytes');
  requireCount(toolBytes, 'toolBytes');
  // More tools than body is no reading of a request; the body is then counted as tools alone.
  const tools = Math.min(toolBytes, bodyBytes);
  const list = tools > 0 ? tools / BYTES_PER_TOOL_TOKEN + TOOL_LIST_TOKENS : 0;
  return Math.ceil((bodyBytes - tools) / BYTES_PER_INPUT_TOKEN + list);
}

/**
 * The `max_tokens` a call on `row` is allowed: the request's own value capped at the
 * row's `maxOutputTokens` or MAX_TOKENS_CLAMP, or the cap when the request names none. A value below 1 is
 * refused rather than quietly raised, so the caller sees the bad request.
 */
export function clampMaxTokens(
  row: Pick<AiPriceRow, 'maxOutputTokens'>,
  requested: number | undefined
): number {
  const cap = Math.min(row.maxOutputTokens ?? MAX_TOKENS_CLAMP, MAX_TOKENS_CLAMP);
  if (requested === undefined) return cap;
  if (!Number.isFinite(requested) || requested < 1) {
    throw new RangeError(`max_tokens must be a finite number of at least 1, got ${requested}`);
  }
  return Math.min(Math.floor(requested), cap);
}

/** The price of a call in millionths of a credit. */
function microCredits(row: AiPriceRow, input: InputSplit, outTokens: number): number {
  return (
    input.uncached * row.creditsPerMTokIn +
    input.cacheRead * row.creditsPerMTokCacheRead +
    input.cacheWrite * row.creditsPerMTokCacheWrite +
    outTokens * row.creditsPerMTokOut
  );
}

/** Input tokens split by price: uncached, read from the prompt cache and written to it. */
interface InputSplit {
  uncached: number;
  cacheRead: number;
  cacheWrite: number;
}

function credits(row: AiPriceRow, input: InputSplit, outTokens: number): number {
  return Math.ceil(microCredits(row, input, outTokens) / 1_000_000);
}

/** The input split a reservation assumes: all of it at the dearest rate, since the request does not say how much the provider will write to or read from its cache. */
function dearestSplit(row: AiPriceRow, inTokens: number): InputSplit {
  const splits: InputSplit[] = [
    { uncached: inTokens, cacheRead: 0, cacheWrite: 0 },
    { uncached: 0, cacheRead: inTokens, cacheWrite: 0 },
    { uncached: 0, cacheRead: 0, cacheWrite: inTokens },
  ];
  return splits.reduce((a, b) => (microCredits(row, b, 0) > microCredits(row, a, 0) ? b : a));
}

/** Credits a reservation holds: estimated input at the dearest rate plus the clamped output. */
export function worstCaseCredits(
  row: AiPriceRow,
  bodyBytes: number,
  requestedMaxTokens: number | undefined,
  toolBytes = 0
): number {
  const input = dearestSplit(row, estimateInputTokens(bodyBytes, toolBytes));
  return credits(row, input, clampMaxTokens(row, requestedMaxTokens));
}

/** A checked usage report as the split its row prices; cache counts past the prompt tokens never make a negative uncached count. */
function splitOf(usage: TokenUsage): InputSplit {
  requireCount(usage.promptTokens, 'promptTokens');
  requireCount(usage.completionTokens, 'completionTokens');
  const cacheRead = usage.cacheReadTokens ?? 0;
  const cacheWrite = usage.cacheWriteTokens ?? 0;
  requireCount(cacheRead, 'cacheReadTokens');
  requireCount(cacheWrite, 'cacheWriteTokens');
  const uncached = Math.max(0, usage.promptTokens - cacheRead - cacheWrite);
  return { uncached, cacheRead, cacheWrite };
}

/** Credits charged for the usage the stream reported, each kind of token at its own rate. */
export function actualCredits(row: AiPriceRow, usage: TokenUsage): number {
  return credits(row, splitOf(usage), usage.completionTokens);
}
