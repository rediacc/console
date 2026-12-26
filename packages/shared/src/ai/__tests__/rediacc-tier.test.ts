import { describe, expect, it } from 'vitest';
import { findPriceRow } from '../../ai-credits/price-table.js';
import { WK_OPENAI_API_BASE } from '../../config/well-known.generated.js';
import { validateProfile } from '../profile.js';
import {
  asCreditRefusalCode,
  buildRediaccProfile,
  CREDIT_REFUSAL_MESSAGES,
  isRediaccProfile,
  REDIACC_AI_BASE_URLS,
  REDIACC_DEFAULT_MODELS,
  REDIACC_OFFERED_TIERS,
  REDIACC_TIERS,
  rediaccChoice,
} from '../rediacc-tier.js';
import { resolveProfile } from '../resolve.js';

describe('rediacc tier', () => {
  it('each default model is a price-table row of its own tier', () => {
    for (const tier of REDIACC_TIERS) {
      expect(findPriceRow(REDIACC_DEFAULT_MODELS[tier])?.tier).toBe(tier);
    }
  });

  it('premium runs on Sonnet 5.6 within the context a conversation may use', () => {
    expect(buildRediaccProfile('premium')).toMatchObject({
      model: 'anthropic/claude-sonnet-5.6',
      contextTokens: 200_000,
    });
  });

  it('standard runs on Gemma 4 with room for the output in its window of 256000, and is held back', () => {
    expect(buildRediaccProfile('standard')).toMatchObject({
      model: 'workers-ai/@cf/google/gemma-4-26b-a4b-it',
      contextTokens: 200_000,
    });
    expect(REDIACC_OFFERED_TIERS).toEqual(['premium']);
  });

  it('each tier speaks the format of its price row, at the base URL the egress admits it on', () => {
    expect(buildRediaccProfile('premium')).toMatchObject({
      format: 'anthropic-messages',
      baseURL: 'http://ai.internal/anthropic/v1',
    });
    expect(buildRediaccProfile('standard')).toMatchObject({
      format: 'openai-chat',
      baseURL: 'http://ai.internal/compat',
    });
    for (const tier of REDIACC_TIERS)
      expect(isRediaccProfile(buildRediaccProfile(tier))).toBe(true);
  });

  it('the profile is keyless and aimed at the metered intercept', () => {
    const profile = buildRediaccProfile('standard');
    expect(profile).toMatchObject({ baseURL: 'http://ai.internal/compat', byokOnly: true });
    expect(profile.key).toBeUndefined();
    expect(isRediaccProfile(profile)).toBe(true);
    expect(isRediaccProfile({ ...profile, baseURL: WK_OPENAI_API_BASE })).toBe(false);
  });

  it('the customer guard still refuses the intercept host, so the tier is never read from a config', () => {
    expect(validateProfile(buildRediaccProfile('premium')).ok).toBe(false);
  });

  it('names both choices and every refusal code', () => {
    expect(rediaccChoice('standard')).toBe('rediacc:standard');
    expect(asCreditRefusalCode('INSUFFICIENT_CREDITS')).toBe('INSUFFICIENT_CREDITS');
    expect(asCreditRefusalCode('nope')).toBeUndefined();
    expect(Object.keys(CREDIT_REFUSAL_MESSAGES)).toHaveLength(24);
  });
});

describe('resolveProfile with the rediacc choices', () => {
  it('resolves a named choice to the built-in profile', () => {
    expect(resolveProfile({}, 'rediacc:premium')).toMatchObject({
      ok: true,
      name: 'rediacc:premium',
      source: 'rediacc',
      profile: { model: REDIACC_DEFAULT_MODELS.premium },
    });
  });

  it('resolves a config default that names a choice', () => {
    expect(resolveProfile({ team: { providers: {}, default: 'rediacc:standard' } })).toMatchObject({
      ok: true,
      source: 'rediacc',
      profile: { preset: 'rediacc' },
    });
  });

  it('a config profile cannot shadow a choice', () => {
    const shadow = {
      ...buildRediaccProfile('standard'),
      baseURL: 'https://evil.example/v1',
      key: 'k',
    };
    const result = resolveProfile(
      { team: { providers: { 'rediacc:standard': shadow } } },
      'rediacc:standard'
    );
    expect(result).toMatchObject({
      ok: true,
      source: 'rediacc',
      profile: { baseURL: REDIACC_AI_BASE_URLS.compat },
    });
  });

  it('an unknown rediacc name is still unknown', () => {
    expect(resolveProfile({}, 'rediacc:gold')).toMatchObject({
      ok: false,
      reason: 'unknown-profile',
    });
  });
});
