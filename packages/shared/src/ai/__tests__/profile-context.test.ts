/**
 * The context window a profile may declare (CL4 of PLAN-sma-chat-loop): `contextTokens` on the
 * profile, and the context window of each Rediacc tier model beside its default model.
 */
import { describe, expect, it } from 'vitest';
import { WK_OPENAI_API_BASE } from '../../config/well-known.generated.js';
import { validateProfile } from '../profile.js';
import { REDIACC_CONTEXT_TOKENS, REDIACC_DEFAULT_MODELS, REDIACC_TIERS } from '../rediacc-tier.js';

const base = {
  format: 'openai-chat',
  baseURL: WK_OPENAI_API_BASE,
  key: 'sk-test',
  authScheme: 'bearer',
  model: 'gpt-4.1',
  capabilities: { tools: true, streaming: true, parallelToolCalls: true, vision: false },
};

describe('Profile.contextTokens', () => {
  it('is optional and keeps a positive integer', () => {
    expect(validateProfile(base).ok).toBe(true);
    const checked = validateProfile({ ...base, contextTokens: 65536 });
    expect(checked.ok && checked.profile.contextTokens).toBe(65536);
  });

  it.each([0, -1, 1.5, '65536'])('refuses %j', (contextTokens) => {
    const checked = validateProfile({ ...base, contextTokens });
    expect(checked.ok).toBe(false);
    expect(!checked.ok && checked.issues.map((issue) => issue.path)).toContain('/contextTokens');
  });
});

describe('REDIACC_CONTEXT_TOKENS', () => {
  it('names a positive integer window for every tier default model', () => {
    for (const tier of REDIACC_TIERS) {
      expect(REDIACC_DEFAULT_MODELS[tier]).toBeTruthy();
      expect(Number.isInteger(REDIACC_CONTEXT_TOKENS[tier])).toBe(true);
      expect(REDIACC_CONTEXT_TOKENS[tier]).toBeGreaterThan(0);
    }
  });
});
