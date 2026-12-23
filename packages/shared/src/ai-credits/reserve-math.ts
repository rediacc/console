/**
 * Credit arithmetic of reserve and commit (agent/plans/PLAN-console-ai-credits.md D5).
 *
 * `worstCaseCredits` is what a reservation holds before the call: the input
 * tokens estimated from the request body at one token per 3 bytes, plus the
 * clamped `max_tokens` as if all of it were produced. `actualCredits` is what
 * commit charges from the stream's final usage chunk. Both round up to a whole
 * credit, so a call never costs a fraction the ledger cannot hold, and the
 * worst case is never below the actual charge for usage within the estimate.
 */

import type { AiPriceRow } from './price-table.js';

/** Hard ceiling on `max_tokens` for any call through the Rediacc tier. */
export const MAX_TOKENS_CLAMP = 8192;

/** Bytes of request body counted as one input token in the worst case. */
export const BYTES_PER_INPUT_TOKEN = 3;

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

/** Input tokens estimated from the request body length in bytes. */
export function estimateInputTokens(bodyBytes: number): number {
  requireCount(bodyBytes, 'bodyBytes');
  return Math.ceil(bodyBytes / BYTES_PER_INPUT_TOKEN);
}

/**
 * The `max_tokens` a call is allowed: the request's own value capped at
 * MAX_TOKENS_CLAMP, or the cap when the request names none. A value below 1 is
 * refused rather than quietly raised, so the caller sees the bad request.
 */
export function clampMaxTokens(requested: number | undefined): number {
  if (requested === undefined) return MAX_TOKENS_CLAMP;
  if (!Number.isFinite(requested) || requested < 1) {
    throw new RangeError(`max_tokens must be a finite number of at least 1, got ${requested}`);
  }
  return Math.min(Math.floor(requested), MAX_TOKENS_CLAMP);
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

/**
 * What a call weighs against a conversation's cap: every token counted by its price against a fresh
 * input token of the same row, so a prompt read back from the cache weighs what it costs and not what
 * it counts. A conversation at the cap has cost as much as that many fresh input tokens.
 */
function weighed(row: AiPriceRow, input: InputSplit, outTokens: number): number {
  return Math.ceil(microCredits(row, input, outTokens) / row.creditsPerMTokIn);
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
  return splits.reduce((a, b) => (weighed(row, b, 0) > weighed(row, a, 0) ? b : a));
}

/** Credits a reservation holds: estimated input at the dearest rate plus the clamped output. */
export function worstCaseCredits(
  row: AiPriceRow,
  bodyBytes: number,
  requestedMaxTokens: number | undefined
): number {
  const input = dearestSplit(row, estimateInputTokens(bodyBytes));
  return credits(row, input, clampMaxTokens(requestedMaxTokens));
}

/** The most a call can weigh against its conversation's cap: {@link worstCaseCredits} in fresh input tokens. */
export function worstCaseWeight(
  row: AiPriceRow,
  bodyBytes: number,
  requestedMaxTokens: number | undefined
): number {
  const input = dearestSplit(row, estimateInputTokens(bodyBytes));
  return weighed(row, input, clampMaxTokens(requestedMaxTokens));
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

/** What the usage the stream reported weighs against its conversation's cap, in fresh input tokens. */
export function actualWeight(row: AiPriceRow, usage: TokenUsage): number {
  return weighed(row, splitOf(usage), usage.completionTokens);
}
