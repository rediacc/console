/**
 * The live model listing (services/ai/models.ts): the page cap, the failure shapes and the
 * secret redaction, against a scripted provider fetch.
 */
import type { Profile } from '@rediacc/shared/ai';
import {
  WK_ANTHROPIC_API_BASE,
  WK_OPENAI_API_BASE,
} from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it } from 'vitest';
import { listProviderModels } from '../models.js';

const PROFILE: Profile = {
  format: 'anthropic-messages',
  baseURL: WK_ANTHROPIC_API_BASE,
  key: 'sk-secret-1',
  authScheme: 'x-api-key',
  model: 'claude-sonnet-5-5',
  headers: { 'x-extra': 'hdr-secret-2' },
  capabilities: { tools: true, streaming: true, parallelToolCalls: false, vision: false },
};

const asFetch = (fn: (url: string) => Promise<Response>) =>
  ((input: string | URL) => fn(String(input))) as typeof globalThis.fetch;

describe('listProviderModels', () => {
  it('stops after ten pages of a provider that never ends its pages', async () => {
    let calls = 0;
    const result = await listProviderModels(PROFILE, {
      fetch: asFetch(() => {
        calls += 1;
        return Promise.resolve(
          Response.json({ data: [{ id: `m-${calls}` }], has_more: true, last_id: `m-${calls}` })
        );
      }),
    });
    expect(calls).toBe(10);
    expect(result.ok && result.models).toHaveLength(10);
  });

  it('cuts the key and header values out of a transport error', async () => {
    const result = await listProviderModels(PROFILE, {
      fetch: asFetch(() => Promise.reject(new Error('socket closed: sk-secret-1 / hdr-secret-2'))),
    });
    expect(result).toEqual({
      ok: false,
      reason: 'provider-error',
      message: 'socket closed: [redacted] / [redacted]',
    });
  });

  it('refuses an answer without a data array, and a profile that fails its check', async () => {
    const noData = await listProviderModels(PROFILE, {
      fetch: asFetch(() => Promise.resolve(Response.json({ models: [] }))),
    });
    expect(noData).toMatchObject({ ok: false, reason: 'provider-error', status: 200 });

    const refused = await listProviderModels(
      { ...PROFILE, baseURL: 'http://127.0.0.1/v1' },
      { fetch: asFetch(() => Promise.reject(new Error('must not be called'))) }
    );
    expect(refused).toMatchObject({ ok: false, reason: 'profile-refused' });
  });
});

describe('effort levels from the listing (operator ruling 2026-11-30)', () => {
  const capture = (body: unknown, seen: { init?: RequestInit }) =>
    ((_input: string | URL, init?: RequestInit) => {
      seen.init = init;
      return Promise.resolve(Response.json(body));
    }) as typeof globalThis.fetch;

  it('reads Anthropic capabilities.effort and asks with the current API version', async () => {
    const seen: { init?: RequestInit } = {};
    const result = await listProviderModels(PROFILE, {
      fetch: capture(
        {
          data: [
            {
              id: 'claude-opus-5-5',
              capabilities: {
                effort: {
                  low: { supported: true },
                  medium: { supported: true },
                  high: { supported: true },
                  xhigh: { supported: true },
                  max: { supported: true },
                },
              },
            },
            { id: 'claude-old', capabilities: { effort: { low: { supported: false } } } },
          ],
          has_more: false,
        },
        seen
      ),
    });
    expect(result.ok && result.models).toEqual([
      { id: 'claude-opus-5-5', effort: ['low', 'medium', 'high', 'xhigh', 'max'] },
      { id: 'claude-old' },
    ]);
    expect(new Headers(seen.init?.headers).get('anthropic-version')).toBe('2026-10-21');
  });

  it("reads DeepSeek's effort.supported_levels, and offers OpenAI's overlay only on OpenAI", async () => {
    const deepseek: Profile = {
      ...PROFILE,
      format: 'openai-chat',
      authScheme: 'bearer',
      baseURL: 'https://api.deepseek.com',
      headers: {},
    };
    const listed = await listProviderModels(deepseek, {
      fetch: capture(
        {
          data: [{ id: 'deepseek-v4-pro', effort: { supported_levels: ['high', 'low', 'turbo'] } }],
        },
        {}
      ),
    });
    expect(listed.ok && listed.models).toEqual([
      { id: 'deepseek-v4-pro', effort: ['low', 'high'] },
    ]);

    const ids = { data: [{ id: 'gpt-5-mini' }, { id: 'gpt-4.1' }] };
    const openai = await listProviderModels(
      { ...deepseek, baseURL: WK_OPENAI_API_BASE },
      { fetch: capture(ids, {}) }
    );
    expect(openai.ok && openai.models).toEqual([
      { id: 'gpt-5-mini', effort: ['low', 'medium', 'high'] },
      { id: 'gpt-4.1' },
    ]);
    // Control: the same ids from another OpenAI-compatible host report no effort.
    const other = await listProviderModels(deepseek, { fetch: capture(ids, {}) });
    expect(other.ok && other.models).toEqual([{ id: 'gpt-5-mini' }, { id: 'gpt-4.1' }]);
    // A preset tag alone does not make another host OpenAI.
    const tagged = await listProviderModels(
      { ...deepseek, preset: 'openai' },
      { fetch: capture(ids, {}) }
    );
    expect(tagged.ok && tagged.models).toEqual([{ id: 'gpt-5-mini' }, { id: 'gpt-4.1' }]);
  });

  it('answers provider-error for a body that fails mid-read and for a JSON null body', async () => {
    const dropped = await listProviderModels(PROFILE, {
      fetch: asFetch(() => {
        const body = new ReadableStream({
          pull(controller) {
            controller.error(new Error('connection dropped'));
          },
        });
        return Promise.resolve(new Response(body, { status: 200 }));
      }),
    });
    expect(dropped).toMatchObject({ ok: false, reason: 'provider-error' });

    const nulled = await listProviderModels(PROFILE, {
      fetch: asFetch(() => Promise.resolve(new Response('null', { status: 200 }))),
    });
    expect(nulled).toMatchObject({ ok: false, reason: 'provider-error', status: 200 });
  });
});

describe('context window from the listing (CL4 of PLAN-sma-chat-loop)', () => {
  const answer = (body: unknown) => asFetch(() => Promise.resolve(Response.json(body)));

  it('reads Anthropic max_input_tokens', async () => {
    const result = await listProviderModels(PROFILE, {
      fetch: answer({
        data: [
          { id: 'claude-sonnet-5-5', max_input_tokens: 200000 },
          { id: 'claude-bad', max_input_tokens: 0 },
          { id: 'claude-text', max_input_tokens: '200000' },
        ],
      }),
    });
    expect(result.ok && result.models.map((model) => model.contextTokens)).toEqual([
      200000,
      undefined,
      undefined,
    ]);
  });

  it('reads llama.cpp meta.n_ctx and yields none without it', async () => {
    const llama: Profile = {
      ...PROFILE,
      format: 'openai-chat',
      baseURL: 'https://llama.example.com/v1',
      authScheme: 'bearer',
    };
    const result = await listProviderModels(llama, {
      fetch: answer({
        data: [
          { id: 'with-ctx', meta: { n_ctx: 65536 } },
          { id: 'without-ctx', meta: { n_vocab: 32000 } },
          { id: 'no-meta' },
        ],
      }),
    });
    expect(result.ok).toBe(true);
    const models = result.ok ? result.models : [];
    expect(models[0]?.contextTokens).toBe(65536);
    expect(models[1]).not.toHaveProperty('contextTokens');
    expect(models[2]).not.toHaveProperty('contextTokens');
  });
});
