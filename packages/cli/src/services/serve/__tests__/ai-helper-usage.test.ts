import { generateText, type LanguageModel, simulateReadableStream, streamText } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it, vi } from 'vitest';
import type { AiUsageReport } from '../../ai/usage.js';
import type { AiRouteDeps } from '../ai-route-types.js';
import { modelBuildersOf } from '../ai-routes-model.js';
import type { SessionPrincipal } from '../sessions.js';

/** The calls a chat makes beside its answer are reported like its own, so the usage page shows what was charged. */

const USAGE = {
  inputTokens: { total: 624, noCache: 24, cacheRead: 600, cacheWrite: undefined },
  outputTokens: { total: 95, text: 20, reasoning: 75 },
};
const PRINCIPAL = { orgId: 'org-1', userId: 'user-1', tokenId: 'tok-1' } as SessionPrincipal;
const NET = { redactKnown: (text: string) => ({ text, redacted: false }) } as never;

function builders(model: LanguageModel, recorded = true) {
  const usage = vi.fn<(principal: SessionPrincipal, report: AiUsageReport | undefined) => void>();
  const chat = {
    createModel: () => model,
    ...(recorded ? { recording: { transcripts: { usage } } } : {}),
  };
  return { ...modelBuildersOf({ chat } as unknown as AiRouteDeps), usage };
}

const answering = (text: string) =>
  new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: 'text' as const, text }],
      finishReason: { unified: 'stop' as const, raw: 'stop' },
      usage: USAGE,
      warnings: [],
    }),
  });

describe('the usage of a chat’s helper calls', () => {
  it('reports the approval check under the profile and conversation of its chat', async () => {
    const routes = builders(answering('{"verdict":"allow","reason":"asked for"}'));
    const options = routes.rediaccOf(PRINCIPAL, 'conv-1', NET);
    const built = routes.buildModel({}, 'rediacc:premium', options);
    if ('refusal' in built) throw new Error(built.refusal.error);
    const verdict = await routes.judgeOf(built.profile, options)({} as never);
    expect(verdict.verdict).toBe('allow');
    expect(routes.usage).toHaveBeenCalledTimes(1);
    expect(routes.usage).toHaveBeenCalledWith(PRINCIPAL, {
      conversationId: 'conv-1',
      profile: 'rediacc:premium',
      provider: 'rediacc',
      format: 'anthropic-messages',
      calls: [
        {
          model: 'anthropic/claude-sonnet-5.6',
          inputTokens: 624,
          outputTokens: 95,
          cachedTokens: 600,
          latencyMs: expect.any(Number),
          outcome: 'ok',
        },
      ],
    });
  });

  it('reports a call asked on the chat’s own model, and a failed one, but no streamed answer', async () => {
    const model = answering('no offer');
    model.doStream = async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: 'stream-start' as const, warnings: [] },
          {
            type: 'finish' as const,
            finishReason: { unified: 'stop' as const, raw: 'stop' },
            usage: USAGE,
          },
        ],
      }),
    });
    const routes = builders(model);
    const options = routes.rediaccOf(PRINCIPAL, 'conv-1', NET);
    const built = routes.buildModel({}, 'rediacc:premium', options);
    if ('refusal' in built) throw new Error(built.refusal.error);
    await streamText({ model: built.model, prompt: 'hi' }).text;
    expect(routes.usage).not.toHaveBeenCalled();
    await generateText({ model: built.model, prompt: 'classify' });
    model.doGenerate = () => Promise.reject(new Error('down'));
    await expect(
      generateText({ model: built.model, prompt: 'x', maxRetries: 0 })
    ).rejects.toThrow();
    expect(routes.usage.mock.calls.map(([, report]) => report?.calls[0]?.outcome)).toEqual([
      'ok',
      'error',
    ]);
  });

  it('leaves the model as it is when no turn is recorded', () => {
    const model = answering('x');
    const routes = builders(model, false);
    const built = routes.buildModel({}, 'rediacc:premium', routes.rediaccOf(PRINCIPAL, 'c', NET));
    expect('model' in built && built.model).toBe(model);
  });
});
