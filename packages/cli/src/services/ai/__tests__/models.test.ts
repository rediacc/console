/**
 * The live model listing (services/ai/models.ts): the page cap, the failure shapes and the
 * secret redaction, against a scripted provider fetch.
 */
import type { Profile } from '@rediacc/shared/ai';
import { WK_ANTHROPIC_API_BASE } from '@rediacc/shared/config/well-known.generated';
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
