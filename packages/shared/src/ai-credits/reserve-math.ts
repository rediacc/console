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

/** Input tokens split by price: uncached, read from the prompt cache and written to it. */
interface InputSplit {
  uncached: number;
  cacheRead: number;
  cacheWrite: number;
}

function credits(row: AiPriceRow, input: InputSplit, outTokens: number): number {
  return Math.ceil(
    (input.uncached * row.creditsPerMTokIn +
      input.cacheRead * row.creditsPerMTokCacheRead +
      input.cacheWrite * row.creditsPerMTokCacheWrite +
      outTokens * row.creditsPerMTokOut) /
      1_000_000
  );
}

/**
 * Credits a reservation holds: estimated input plus the clamped output, the input at the dearer of
 * the uncached, cache write and cache read rates, since the request does not say how much of it the
 * provider will write to or read from its cache.
 */
export function worstCaseCredits(
  row: AiPriceRow,
  bodyBytes: number,
  requestedMaxTokens: number | undefined
): number {
  const inTokens = estimateInputTokens(bodyBytes);
  const outTokens = clampMaxTokens(requestedMaxTokens);
  const splits: InputSplit[] = [
    { uncached: inTokens, cacheRead: 0, cacheWrite: 0 },
    { uncached: 0, cacheRead: inTokens, cacheWrite: 0 },
    { uncached: 0, cacheRead: 0, cacheWrite: inTokens },
  ];
  return Math.max(...splits.map((split) => credits(row, split, outTokens)));
}

/**
 * Credits charged for the usage the stream reported. Cache reads and writes are taken out of the
 * prompt tokens they belong to; a report whose cache counts exceed its prompt tokens is charged on
 * the cache counts, never on a negative uncached count.
 */
export function actualCredits(row: AiPriceRow, usage: TokenUsage): number {
  requireCount(usage.promptTokens, 'promptTokens');
  requireCount(usage.completionTokens, 'completionTokens');
  const cacheRead = usage.cacheReadTokens ?? 0;
  const cacheWrite = usage.cacheWriteTokens ?? 0;
  requireCount(cacheRead, 'cacheReadTokens');
  requireCount(cacheWrite, 'cacheWriteTokens');
  const uncached = Math.max(0, usage.promptTokens - cacheRead - cacheWrite);
  return credits(row, { uncached, cacheRead, cacheWrite }, usage.completionTokens);
}
