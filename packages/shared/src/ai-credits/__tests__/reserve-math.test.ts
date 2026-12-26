import { describe, expect, it } from 'vitest';
import { PRICE_TABLE } from '../price-table.js';
import {
  actualCredits,
  clampMaxTokens,
  estimateInputTokens,
  MAX_TOKENS_CLAMP,
  worstCaseCredits,
} from '../reserve-math.js';

const row = {
  ...PRICE_TABLE[0],
  creditsPerMTokIn: 1000,
  creditsPerMTokOut: 4000,
  maxOutputTokens: MAX_TOKENS_CLAMP,
};

describe('reserve math', () => {
  it('estimates one token per 1.9 bytes of text, rounding up', () => {
    expect(estimateInputTokens(0)).toBe(0);
    expect(estimateInputTokens(1)).toBe(1);
    expect(estimateInputTokens(2)).toBe(2);
    expect(estimateInputTokens(1_900)).toBe(1_000);
  });

  // The bytes a token took in one text, by Anthropic's count (Claude Sonnet 5.6, 2026-12-25).
  it.each([
    ['English', 3.02],
    ['Chinese', 2.38],
    ['Turkish', 2.01],
    ['German', 1.98],
  ])('holds at least the tokens of a long chat in %s', (_language, bytesPerToken) => {
    expect(estimateInputTokens(Math.floor(100_000 * bytesPerToken))).toBeGreaterThanOrEqual(
      100_000
    );
  });

  // Anthropic's own counts for our chat (token counting endpoint, Claude Sonnet 5.6, 2026-12-25).
  it.each([
    ['all 103 tools', 85_370, 31_092],
    ['the 27 a chat could load at first', 30_115, 11_434],
    ["the chat's own 7", 9_054, 4_068],
  ])('holds at least the tokens of %s, and at most a fifth more', (_what, toolBytes, tokens) => {
    const held = estimateInputTokens(toolBytes, toolBytes);
    expect(held).toBeGreaterThanOrEqual(tokens);
    expect(held).toBeLessThan(tokens * 1.2);
  });

  it.each([
    ['repo_push', 2_013, 735],
    ['repo_secret_get, the densest command', 708, 281],
  ])('holds at least the tokens of one more tool, %s', (_what, bytes, tokens) => {
    const more = estimateInputTokens(30_115 + bytes, 30_115 + bytes);
    expect(more - estimateInputTokens(30_115, 30_115)).toBeGreaterThanOrEqual(tokens);
  });

  it('counts tools and text each at its own rate, and never more tools than body', () => {
    expect(estimateInputTokens(1_900 + 2_500, 2_500)).toBe(1_000 + 1_000 + 450);
    expect(estimateInputTokens(2_500, 9_999)).toBe(1_000 + 450);
    expect(() => estimateInputTokens(1, -1)).toThrow(RangeError);
    // Without the word of the proxy a definition counts as text, which holds more.
    expect(worstCaseCredits(row, 30_000, 1, 30_000)).toBeLessThan(worstCaseCredits(row, 30_000, 1));
  });

  it('clamps max_tokens and defaults to the clamp', () => {
    expect(clampMaxTokens({}, undefined)).toBe(MAX_TOKENS_CLAMP);
    expect(clampMaxTokens({}, 100_000)).toBe(MAX_TOKENS_CLAMP);
    expect(clampMaxTokens({}, 512.9)).toBe(512);
    expect(clampMaxTokens({ maxOutputTokens: 2048 }, undefined)).toBe(2048);
    expect(clampMaxTokens({ maxOutputTokens: 2048 }, 8192)).toBe(2048);
    expect(clampMaxTokens({ maxOutputTokens: 2048 }, 100)).toBe(100);
    expect(clampMaxTokens({ maxOutputTokens: 100_000 }, undefined)).toBe(MAX_TOKENS_CLAMP);
  });

  it('refuses a max_tokens below 1 or not finite', () => {
    expect(() => clampMaxTokens({}, 0)).toThrow(RangeError);
    expect(() => clampMaxTokens({}, Number.NaN)).toThrow(RangeError);
  });

  it('computes the worst case from the body and the clamped output', () => {
    // 1_900_000 bytes -> 1_000_000 input tokens, output clamped to MAX_TOKENS_CLAMP.
    expect(worstCaseCredits(row, 1_900_000, 500_000)).toBe(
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

  it.each(PRICE_TABLE)(
    'the dearest of these splits of the estimate costs exactly the worst case on $model',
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
      const costs = splits.map(([read, write, output]) =>
        actualCredits(sold, {
          promptTokens,
          completionTokens: cap * output,
          cacheReadTokens: promptTokens * read,
          cacheWriteTokens: promptTokens * write,
        })
      );
      // The dearest split reaches it, so the worst case is the bound and not a figure above it.
      expect(Math.max(...costs)).toBe(worstCaseCredits(sold, bytes, cap));
    }
  );
});
