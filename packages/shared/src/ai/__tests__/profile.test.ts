import { describe, expect, it } from 'vitest';
import {
  WK_ACCOUNT_EGRESS_HOST,
  WK_CF_AI_GATEWAY_BASE,
  WK_OPENAI_API_BASE,
} from '../../config/well-known.generated.js';
import { omitKey } from '../../utils/omit-key.js';
import type { LocalEndpointPolicy } from '../base-url.js';
import { buildProfile, getPreset, LOCAL_AI_BASE_URL, PRESETS } from '../presets.js';
import {
  AiConfigSchema,
  MAX_OUTPUT_TOKENS_CEILING,
  type Profile,
  ProfileSchema,
  validateProfile,
} from '../profile.js';

const base: Profile = {
  format: 'openai-chat',
  baseURL: WK_OPENAI_API_BASE,
  key: 'sk-test',
  authScheme: 'bearer',
  model: 'gpt-4.1',
  capabilities: { tools: true, streaming: true, parallelToolCalls: true, vision: false },
};

describe('ProfileSchema', () => {
  it('accepts a complete profile', () => {
    expect(ProfileSchema.safeParse(base).success).toBe(true);
  });

  it('refuses a missing key without byokOnly, accepts it with byokOnly', () => {
    const noKey = omitKey(base, 'key');
    expect(ProfileSchema.safeParse(noKey).success).toBe(false);
    expect(ProfileSchema.safeParse({ ...noKey, byokOnly: false }).success).toBe(false);
    expect(
      ProfileSchema.safeParse({
        ...noKey,
        byokOnly: true,
        headers: { 'cf-aig-authorization': 'Bearer t' },
      }).success
    ).toBe(true);
  });

  it('refuses an empty key', () => {
    expect(ProfileSchema.safeParse({ ...base, key: '' }).success).toBe(false);
  });

  it('refuses an unknown format, auth scheme and extra field', () => {
    expect(ProfileSchema.safeParse({ ...base, format: 'gemini-native' }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ...base, authScheme: 'basic' }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ...base, apiKey: 'x' }).success).toBe(false);
  });

  it('requires every capability flag and the model', () => {
    expect(
      ProfileSchema.safeParse({ ...base, capabilities: { tools: true, streaming: true } }).success
    ).toBe(false);
    expect(ProfileSchema.safeParse({ ...base, model: '' }).success).toBe(false);
  });

  it('takes an optional whole, positive output token cap up to the ceiling', () => {
    expect(ProfileSchema.safeParse({ ...base, maxOutputTokens: 2048 }).success).toBe(true);
    expect(
      ProfileSchema.safeParse({ ...base, maxOutputTokens: MAX_OUTPUT_TOKENS_CEILING }).success
    ).toBe(true);
    for (const bad of [0, -1, 1.5, MAX_OUTPUT_TOKENS_CEILING + 1, '2048']) {
      expect(ProfileSchema.safeParse({ ...base, maxOutputTokens: bad }).success).toBe(false);
    }
  });
});

describe('AiConfigSchema', () => {
  it('accepts named providers with an optional default', () => {
    expect(AiConfigSchema.safeParse({ providers: { main: base }, default: 'main' }).success).toBe(
      true
    );
    expect(AiConfigSchema.safeParse({ providers: {} }).success).toBe(true);
  });

  it('refuses an invalid profile inside providers', () => {
    expect(AiConfigSchema.safeParse({ providers: { main: { ...base, model: '' } } }).success).toBe(
      false
    );
  });
});

describe('validateProfile', () => {
  it('control: a good profile passes', () => {
    const r = validateProfile(base);
    expect(r.ok && r.profile.model).toBe('gpt-4.1');
  });

  it('adds the base URL guard on top of the shape check', () => {
    const r = validateProfile({ ...base, baseURL: `https://${WK_ACCOUNT_EGRESS_HOST}/v1` });
    expect(r).toMatchObject({
      ok: false,
      issues: [{ path: '/baseURL', refusal: 'internal-host' }],
    });
  });

  it('reports shape problems with their path and never reaches the guard', () => {
    const r = validateProfile({ ...base, model: '', baseURL: 'http://10.0.0.1' });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.issues.map((i) => i.path)).toEqual(['/model']);
  });

  it('reports the key rule at /key', () => {
    const noKey = omitKey(base, 'key');
    const r = validateProfile(noKey);
    expect(!r.ok && r.issues.map((i) => i.path)).toEqual(['/key']);
  });
});

/** The model a person types for a preset that suggests none; nothing for the others. */
const typedModel = (id: string) => (getPreset(id)?.suggestedModel ? {} : { model: 'any/model' });

describe('presets', () => {
  const params: Record<string, Record<string, string>> = {
    'cloudflare-ai-gateway': { accountId: 'acc123', gatewayId: 'my-gw' },
    'cloudflare-workers-ai': { accountId: 'acc123' },
    litellm: { host: 'llm.example.com' },
    portkey: { host: 'api.portkey.ai' },
  };

  it('ships the twelve presets of D4, with the DeepSeek Anthropic endpoint and Cloudflare Workers AI, and the on-prem local one', () => {
    expect(PRESETS.map((p) => p.id)).toEqual([
      'anthropic',
      'openai',
      'gemini',
      'mistral',
      'deepseek',
      'deepseek-anthropic',
      'cloudflare-workers-ai',
      'cloudflare-ai-gateway',
      'openrouter',
      'vercel-ai-gateway',
      'litellm',
      'portkey',
      'local',
    ]);
    expect(PRESETS.filter((p) => p.onPremOnly).map((p) => p.id)).toEqual(['local']);
  });

  it.each(PRESETS.map((p) => p.id))(
    'preset %s builds a valid profile that passes the guard',
    (id) => {
      const preset = getPreset(id);
      const built = buildProfile(id, {
        params: params[id],
        ...typedModel(id),
        ...(preset?.byokOnly ? { headers: { 'cf-aig-authorization': 'Bearer t' } } : { key: 'k' }),
      });
      expect(built.ok).toBe(true);
      if (!built.ok || !preset) return;
      expect(built.profile).toMatchObject({
        format: preset.format,
        authScheme: preset.authScheme,
        ...{ model: preset.suggestedModel, ...typedModel(id) },
        preset: id,
      });
      // A cloud preset is https; the on-prem one names the template's own AI service.
      if (preset.onPremOnly) expect(built.profile.baseURL).toBe(LOCAL_AI_BASE_URL);
      else expect(built.profile.baseURL.startsWith('https://')).toBe(true);
      expect(built.profile.baseURL).not.toContain('{');
    }
  );

  it('only anthropic presents its key as x-api-key; the messages format is Anthropic and DeepSeek', () => {
    for (const preset of PRESETS) {
      const anthropic = preset.id === 'anthropic';
      const messages = anthropic || preset.id === 'deepseek-anthropic';
      expect(preset.format === 'anthropic-messages').toBe(messages);
      expect(preset.authScheme === 'x-api-key').toBe(anthropic);
    }
  });

  it('marks only Cloudflare AI Gateway byokOnly, and builds it without a key', () => {
    expect(PRESETS.filter((p) => p.byokOnly).map((p) => p.id)).toEqual(['cloudflare-ai-gateway']);
    const built = buildProfile('cloudflare-ai-gateway', {
      params: params['cloudflare-ai-gateway'],
      headers: { 'cf-aig-authorization': 'Bearer t' },
      model: 'any/model',
    });
    expect(built.ok && built.profile.key).toBeUndefined();
    expect(built.ok && built.profile.byokOnly).toBe(true);
    expect(built.ok && built.profile.baseURL).toBe(`${WK_CF_AI_GATEWAY_BASE}/acc123/my-gw/compat`);
  });

  it('refuses a build without a model where the preset suggests none', () => {
    const built = buildProfile('cloudflare-ai-gateway', {
      params: params['cloudflare-ai-gateway'],
      headers: { 'cf-aig-authorization': 'Bearer t' },
    });
    expect(!built.ok && built.issues.map((i) => i.path)).toEqual(['/model']);
  });

  it('a preset that is not byokOnly refuses a build without a key', () => {
    const built = buildProfile('openai');
    expect(!built.ok && built.issues.map((i) => i.path)).toEqual(['/key']);
  });

  it('takes the operator model over the suggestion', () => {
    const built = buildProfile('openai', { key: 'k', model: 'gpt-4o' });
    expect(built.ok && built.profile.model).toBe('gpt-4o');
  });

  it('requires every placeholder', () => {
    const built = buildProfile('cloudflare-ai-gateway', { params: { accountId: 'a' } });
    expect(!built.ok && built.issues.map((i) => i.path)).toEqual(['/params/gatewayId']);
  });

  it.each([
    ['litellm', { host: 'evil.com/path?x=' }],
    ['litellm', { host: 'user@evil.com' }],
    ['litellm', { host: 'a b.com' }],
    ['cloudflare-ai-gateway', { accountId: 'a/../b', gatewayId: 'g' }],
  ])('a %s placeholder value that adds path or credential text is refused', (id, p) => {
    const built = buildProfile(id, { key: 'k', params: p });
    expect(built.ok).toBe(false);
    expect(!built.ok && built.issues[0].path.startsWith('/params/')).toBe(true);
  });

  it('a self-hosted host that resolves to a private literal is refused by the guard', () => {
    for (const host of ['127.0.0.1', '10.0.0.5', 'localhost', 'litellm.internal']) {
      const built = buildProfile('litellm', { key: 'k', params: { host } });
      expect(built.ok).toBe(false);
      expect(!built.ok && built.issues[0].path).toBe('/baseURL');
    }
  });

  it('refuses an unknown preset', () => {
    expect(buildProfile('nope')).toMatchObject({ ok: false, issues: [{ path: '/preset' }] });
    expect(getPreset('nope')).toBeUndefined();
  });
});

describe('the local preset (Design E of agent/plans/PLAN-sma-onprem-ai.md)', () => {
  const LAN = 'http://10.0.0.5:8080/v1';
  const local: Profile = {
    format: 'openai-chat',
    baseURL: LAN,
    key: 'local-bearer',
    authScheme: 'bearer',
    model: 'gemma-4-12b',
    capabilities: { tools: true, streaming: true, parallelToolCalls: false, vision: false },
    preset: 'local',
  };
  const policy = (
    placement: LocalEndpointPolicy['placement'],
    ...allowedOrigins: string[]
  ): { local: LocalEndpointPolicy } => ({ local: { placement, allowedOrigins } });

  it('refuses a local profile at a listed LAN URL under container mode and admits it under daemon mode', () => {
    expect(validateProfile(local, policy('container', 'http://10.0.0.5:8080'))).toMatchObject({
      ok: false,
      issues: [{ path: '/baseURL', refusal: 'local-off-prem' }],
    });
    const admitted = validateProfile(local, policy('daemon', 'http://10.0.0.5:8080'));
    expect(admitted.ok && admitted.profile.baseURL).toBe(LAN);
  });

  it('refuses a local profile naming an unlisted private address in daemon mode', () => {
    expect(
      validateProfile(
        { ...local, baseURL: 'http://10.0.0.9:8080/v1' },
        policy('daemon', 'http://10.0.0.5:8080')
      )
    ).toMatchObject({ ok: false, issues: [{ path: '/baseURL', refusal: 'local-unlisted' }] });
  });

  it.each([...PRESETS.filter((p) => p.id !== 'local').map((p) => p.id), undefined])(
    'every other preset (%s) still refuses that URL, even on the daemon that lists it',
    (preset) => {
      const other = { ...local, ...(preset ? { preset } : {}) };
      if (!preset) delete (other as { preset?: string }).preset;
      for (const context of [policy('daemon', 'http://10.0.0.5:8080'), {}]) {
        expect(validateProfile(other, context)).toMatchObject({
          ok: false,
          issues: [{ path: '/baseURL', refusal: 'not-https' }],
        });
        expect(
          validateProfile({ ...other, baseURL: 'https://10.0.0.5:8080/v1' }, context)
        ).toMatchObject({
          ok: false,
          issues: [{ path: '/baseURL', refusal: 'private-address' }],
        });
      }
    }
  );

  it('checks the shape alone without a policy, so the account form can save it', () => {
    expect(validateProfile(local).ok).toBe(true);
    expect(validateProfile({ ...local, baseURL: 'http://169.254.169.254/v1' })).toMatchObject({
      ok: false,
      issues: [{ path: '/baseURL', refusal: 'link-local' }],
    });
  });

  it('builds from the preset with a bearer key at the template AI service', () => {
    const built = buildProfile('local', { key: 'local-bearer' });
    expect(built).toMatchObject({
      ok: true,
      profile: {
        baseURL: LOCAL_AI_BASE_URL,
        authScheme: 'bearer',
        format: 'openai-chat',
        preset: 'local',
      },
    });
  });
});
