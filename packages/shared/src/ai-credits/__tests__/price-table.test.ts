import { describe, expect, it } from 'vitest';
import { REDIACC_DEFAULT_MODELS, REDIACC_TIERS } from '../../ai/rediacc-tier.js';
import {
  type AiPriceRow,
  anthropicModelId,
  findPriceRow,
  marginViolations,
  PRICE_TABLE,
  PRICE_TABLE_VERSION,
} from '../price-table.js';

describe('price table', () => {
  it('has a version and unique models', () => {
    expect(PRICE_TABLE_VERSION).toBeGreaterThanOrEqual(1);
    expect(new Set(PRICE_TABLE.map((r) => r.model)).size).toBe(PRICE_TABLE.length);
  });

  it('prices every row at or above the fee and tier margin in both directions', () => {
    expect(marginViolations()).toEqual([]);
  });

  it('refuses a control row priced below the fee', () => {
    const base = PRICE_TABLE[0];
    // Exactly the provider cost in credits: below the 1.05 fee, so both directions fail.
    const control: AiPriceRow = {
      ...base,
      model: 'control/at-cost',
      creditsPerMTokIn: base.providerUsdPerMTokIn * 1000,
      creditsPerMTokOut: base.providerUsdPerMTokOut * 1000,
      creditsPerMTokCacheRead: base.providerUsdPerMTokCacheRead * 1000,
      creditsPerMTokCacheWrite: base.providerUsdPerMTokCacheWrite * 1000,
    };
    const found = marginViolations([control]);
    expect(found.map((v) => v.direction).sort((x, y) => x.localeCompare(y))).toEqual([
      'cache-read',
      'cache-write',
      'in',
      'out',
    ]);
  });

  it('holds a premium row to the larger margin', () => {
    const premium = PRICE_TABLE.find((r) => r.tier === 'premium');
    if (!premium) throw new Error('table has no premium row');
    // Passes the standard 1.15 floor but not the premium 1.30 one.
    const control: AiPriceRow = {
      ...premium,
      model: 'control/premium-at-standard',
      creditsPerMTokIn: Math.ceil(premium.providerUsdPerMTokIn * 1.05 * 1.2 * 1000),
      creditsPerMTokOut: Math.ceil(premium.providerUsdPerMTokOut * 1.05 * 1.2 * 1000),
      creditsPerMTokCacheRead: Math.ceil(premium.providerUsdPerMTokCacheRead * 1.05 * 1.2 * 1000),
      creditsPerMTokCacheWrite: Math.ceil(premium.providerUsdPerMTokCacheWrite * 1.05 * 1.2 * 1000),
    };
    expect(marginViolations([control]).length).toBe(4);
    expect(marginViolations([{ ...control, tier: 'standard' }])).toEqual([]);
  });

  it('finds a sold model and returns nothing for an unknown one', () => {
    expect(findPriceRow(PRICE_TABLE[0].model)).toBe(PRICE_TABLE[0]);
    expect(findPriceRow('openai/not-sold')).toBeUndefined();
  });

  it('sells no OpenAI model, and both default models of the tiers are still sold', () => {
    // The operator's decision of 2026-12-24: OpenAI stays a provider of a customer's own key alone.
    expect(findPriceRow('openai/gpt-5')).toBeUndefined();
    expect(PRICE_TABLE.filter((row) => row.model.startsWith('openai/'))).toEqual([]);
    for (const tier of REDIACC_TIERS) {
      expect(findPriceRow(REDIACC_DEFAULT_MODELS[tier])?.tier).toBe(tier);
    }
  });

  it('sells Sonnet 5.6 at the decided rates and no longer sells the retired Sonnet 4.5', () => {
    // Operator decision 2026-12-23, over the list prices of platform.claude.com read the same day.
    expect(findPriceRow('anthropic/claude-sonnet-5.6')).toEqual({
      model: 'anthropic/claude-sonnet-5.6',
      endpoint: 'messages',
      tier: 'premium',
      providerUsdPerMTokIn: 2,
      providerUsdPerMTokOut: 10,
      providerUsdPerMTokCacheRead: 0.1,
      providerUsdPerMTokCacheWrite: 2.5,
      creditsPerMTokIn: 2740,
      creditsPerMTokOut: 13700,
      creditsPerMTokCacheRead: 137,
      creditsPerMTokCacheWrite: 3425,
      maxOutputTokens: 4096,
    });
    expect(PRICE_TABLE_VERSION).toBe(6);
    expect(findPriceRow('anthropic/claude-sonnet-4-5')).toBeUndefined();
  });

  it('prices Gemma 4 for Standard, which only a bench offers yet: cached input as fresh input, and no Llama 3.3', () => {
    expect(PRICE_TABLE.filter((row) => row.tier === 'standard')).toEqual([
      {
        model: 'workers-ai/@cf/google/gemma-4-26b-a4b-it',
        endpoint: 'compat',
        tier: 'standard',
        providerUsdPerMTokIn: 0.1,
        providerUsdPerMTokOut: 0.3,
        providerUsdPerMTokCacheRead: 0.1,
        providerUsdPerMTokCacheWrite: 0.1,
        creditsPerMTokIn: 121,
        creditsPerMTokOut: 363,
        creditsPerMTokCacheRead: 121,
        creditsPerMTokCacheWrite: 121,
        maxOutputTokens: 2048,
      },
    ]);
  });

  it("names a row by Anthropic's own id, which the gateway's Anthropic address takes", () => {
    expect(anthropicModelId('anthropic/claude-sonnet-5.6')).toBe('claude-sonnet-5-6');
  });
});
