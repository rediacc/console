import { describe, expect, it } from 'vitest';
import { findPriceRow, PRICE_TABLE } from '../price-table.js';
import {
  actualCredits,
  actualWeight,
  clampMaxTokens,
  estimateInputTokens,
  MAX_TOKENS_CLAMP,
  type TokenUsage,
  worstCaseCredits,
  worstCaseWeight,
} from '../reserve-math.js';

const row = { ...PRICE_TABLE[0], creditsPerMTokIn: 1000, creditsPerMTokOut: 4000 };

describe('reserve math', () => {
  it('estimates one input token per 3 bytes, rounding up', () => {
    expect(estimateInputTokens(0)).toBe(0);
    expect(estimateInputTokens(3)).toBe(1);
    expect(estimateInputTokens(4)).toBe(2);
  });

  it('clamps max_tokens and defaults to the clamp', () => {
    expect(clampMaxTokens(undefined)).toBe(MAX_TOKENS_CLAMP);
    expect(clampMaxTokens(100_000)).toBe(MAX_TOKENS_CLAMP);
    expect(clampMaxTokens(512.9)).toBe(512);
  });

  it('refuses a max_tokens below 1 or not finite', () => {
    expect(() => clampMaxTokens(0)).toThrow(RangeError);
    expect(() => clampMaxTokens(Number.NaN)).toThrow(RangeError);
  });

  it('computes the worst case from the body and the clamped output', () => {
    // 3_000_000 bytes -> 1_000_000 input tokens, output clamped to MAX_TOKENS_CLAMP.
    expect(worstCaseCredits(row, 3_000_000, 500_000)).toBe(
      Math.ceil((1_000_000 * 1000 + MAX_TOKENS_CLAMP * 4000) / 1_000_000)
    );
  });

  it('charges actual usage rounded up to a whole credit', () => {
    expect(actualCredits(row, { promptTokens: 1, completionTokens: 0 })).toBe(1);
    expect(actualCredits(row, { promptTokens: 0, completionTokens: 0 })).toBe(0);
    expect(actualCredits(row, { promptTokens: 1000, completionTokens: 1000 })).toBe(5);
  });

  it('keeps the worst case at or above the actual charge for usage inside the estimate', () => {
    const bodyBytes = 30_000;
    const worst = worstCaseCredits(row, bodyBytes, 2000);
    const actual = actualCredits(row, {
      promptTokens: estimateInputTokens(bodyBytes),
      completionTokens: 2000,
    });
    expect(worst).toBeGreaterThanOrEqual(actual);
  });

  it('rejects negative usage', () => {
    expect(() => actualCredits(row, { promptTokens: -1, completionTokens: 0 })).toThrow(RangeError);
  });

  describe('prompt cache pricing', () => {
    const cached = {
      ...row,
      creditsPerMTokCacheRead: 100,
      creditsPerMTokCacheWrite: 1250,
    };

    it('prices uncached input, cache reads and cache writes apart', () => {
      // 1M prompt tokens: 600k read, 300k written, 100k uncached.
      expect(
        actualCredits(cached, {
          promptTokens: 1_000_000,
          completionTokens: 0,
          cacheReadTokens: 600_000,
          cacheWriteTokens: 300_000,
        })
      ).toBe(Math.ceil((100_000 * 1000 + 600_000 * 100 + 300_000 * 1250) / 1_000_000));
      // control: the same prompt with no cache counts is all uncached input
      expect(actualCredits(cached, { promptTokens: 1_000_000, completionTokens: 0 })).toBe(1000);
    });

    it('never charges a negative uncached count when the cache counts exceed the prompt tokens', () => {
      expect(
        actualCredits(cached, { promptTokens: 10, completionTokens: 0, cacheReadTokens: 1_000_000 })
      ).toBe(100);
    });

    it('rejects a negative cache count', () => {
      expect(() =>
        actualCredits(cached, { promptTokens: 1, completionTokens: 0, cacheWriteTokens: -1 })
      ).toThrow(RangeError);
    });

    it('reserves the input at the cache write rate when it is the dearer one', () => {
      const bodyBytes = 30_000;
      const worst = worstCaseCredits(cached, bodyBytes, 2000);
      const allWritten = actualCredits(cached, {
        promptTokens: estimateInputTokens(bodyBytes),
        completionTokens: 2000,
        cacheWriteTokens: estimateInputTokens(bodyBytes),
      });
      expect(worst).toBeGreaterThanOrEqual(allWritten);
      expect(worst).toBeGreaterThan(worstCaseCredits(row, bodyBytes, 2000));
    });

    it('reserves at the cache read rate when a row makes it the dearest', () => {
      const dearRead = {
        ...cached,
        creditsPerMTokIn: 100,
        creditsPerMTokCacheWrite: 50,
        creditsPerMTokCacheRead: 900,
      };
      const bodyBytes = 30_000;
      const allRead = actualCredits(dearRead, {
        promptTokens: estimateInputTokens(bodyBytes),
        completionTokens: 2000,
        cacheReadTokens: estimateInputTokens(bodyBytes),
      });
      const worst = worstCaseCredits(dearRead, bodyBytes, 2000);
      expect(worst).toBeGreaterThanOrEqual(allRead);
      expect(worst).toBeGreaterThan(
        worstCaseCredits({ ...dearRead, creditsPerMTokCacheRead: 1 }, bodyBytes, 2000)
      );
    });
  });

  describe('the weight of a call against its conversation', () => {
    const sonnet = findPriceRow('anthropic/claude-sonnet-5.6');
    if (!sonnet) throw new Error('no row for the premium model');
    const weigh = (usage: Partial<TokenUsage>) =>
      actualWeight(sonnet, { promptTokens: 0, completionTokens: 0, ...usage });

    it('counts each kind of token by its price against a fresh input token', () => {
      expect(weigh({ promptTokens: 20_000 })).toBe(20_000);
      expect(weigh({ promptTokens: 20_000, cacheReadTokens: 20_000 })).toBe(1000);
      expect(weigh({ promptTokens: 20_000, cacheWriteTokens: 20_000 })).toBe(25_000);
      expect(weigh({ completionTokens: 1000 })).toBe(5000);
    });

    it.each(PRICE_TABLE)(
      'the heaviest of these splits of the estimate weighs exactly the worst case on $model',
      (sold) => {
        const [bytes, cap] = [60_000, 1000];
        const promptTokens = estimateInputTokens(bytes);
        // The shares of the prompt read from and written to the cache, and of the output cap used.
        const splits = [
          [0, 0, 1],
          [1, 0, 1],
          [0, 1, 1],
          [0.5, 0.25, 1],
          [0.25, 0.75, 1],
          [0, 1, 0],
        ];
        const weights = splits.map(([read, write, output]) =>
          actualWeight(sold, {
            promptTokens,
            completionTokens: cap * output,
            cacheReadTokens: promptTokens * read,
            cacheWriteTokens: promptTokens * write,
          })
        );
        // The dearest split reaches it, so the worst case is the bound and not a figure above it.
        expect(Math.max(...weights)).toBe(worstCaseWeight(sold, bytes, cap));
      }
    );
  });
});
