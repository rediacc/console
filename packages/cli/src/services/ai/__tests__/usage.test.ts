/**
 * AI usage capture (operator ask 2026-11-30): the loop tells each model call with the tokens the
 * provider answered, a turn folds its calls into one report naming no key or URL, and the reporter
 * posts it with the executor token, retrying a 5xx, never failing the chat.
 */

import { buildRediaccProfile, type Profile } from '@rediacc/shared/ai';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { APICallError, simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it, vi } from 'vitest';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { runAiTurn } from '../loop.js';
import { type AiRecorder, AiTranscripts } from '../recorder.js';
import {
  AI_USAGE_ATTEMPTS,
  type AiModelCall,
  type AiUsageReport,
  createAiUsageReporter,
  MAX_USAGE_CALLS,
  providerOf,
  turnUsage,
} from '../usage.js';

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV4['doStream']>>['stream'] extends ReadableStream<infer P>
    ? P
    : never;

const usageOf = (input: number, output: number, cacheRead?: number, cacheWrite?: number) => ({
  inputTokens: {
    total: input,
    noCache: input - (cacheRead ?? 0) - (cacheWrite ?? 0),
    cacheRead,
    cacheWrite,
  },
  outputTokens: { total: output, text: output, reasoning: undefined },
});

function step(parts: StreamPart[]) {
  return {
    stream: simulateReadableStream({
      chunks: [
        { type: 'stream-start', warnings: [] } as StreamPart,
        { type: 'response-metadata', modelId: 'claude-sonnet-4-5-20250929' } as StreamPart,
        ...parts,
      ],
    }),
  };
}

const toolStep = () =>
  step([
    { type: 'tool-call', toolCallId: 't1', toolName: 'plan', input: '{"steps":["a"]}' },
    {
      type: 'finish',
      usage: usageOf(1200, 80, 1000),
      finishReason: { unified: 'tool-calls', raw: 'tool_use' },
    },
  ]);

const textStep = () =>
  step([
    { type: 'text-start', id: 'x' },
    { type: 'text-delta', id: 'x', delta: 'done' },
    { type: 'text-end', id: 'x' },
    {
      type: 'finish',
      usage: usageOf(1400, 30),
      finishReason: { unified: 'stop', raw: 'end_turn' },
    },
  ]);

async function turn(model: MockLanguageModelV4, onModelCall?: (call: AiModelCall) => void) {
  const events: AiEvent[] = [];
  await runAiTurn({
    model,
    tools: {},
    messages: [{ role: 'user', content: 'hi' }],
    emit: (event) => events.push(event),
    issueApproval: () => 'token',
    ...(onModelCall ? { onModelCall } : {}),
  });
  return events;
}

const PROFILE: Profile = {
  format: 'anthropic-messages',
  baseURL: 'https://gateway.example.com/v1/account-123/anthropic?x=1',
  key: 'sk-ant-secret',
  authScheme: 'x-api-key',
  model: 'claude-sonnet-4-5',
  capabilities: { tools: true, streaming: true, parallelToolCalls: true, vision: false },
};

describe('the loop tells each model call', () => {
  it('reports both steps of a turn with their tokens, cached tokens, model id and latency', async () => {
    const calls: AiModelCall[] = [];
    const model = new MockLanguageModelV4({ doStream: [toolStep(), textStep()] });
    const events = await turn(model, (call) => calls.push(call));
    expect(events.at(-1)).toMatchObject({ type: 'finish' });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({
      model: 'claude-sonnet-4-5-20250929',
      inputTokens: 1200,
      outputTokens: 80,
      cachedTokens: 1000,
      outcome: 'ok',
    });
    expect(calls[1]).toMatchObject({ inputTokens: 1400, outputTokens: 30, outcome: 'ok' });
    expect(calls[1]?.cachedTokens).toBeUndefined();
    for (const call of calls) expect(call.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('counts the wait for the first word of each call in its time', async () => {
    const calls: AiModelCall[] = [];
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const answers = [
      { after: 120, step: toolStep() },
      { after: 40, step: textStep() },
    ];
    const model = new MockLanguageModelV4({
      doStream: async () => {
        const next = answers.shift();
        if (!next) throw new Error('asked once too often');
        await wait(next.after);
        return next.step;
      },
    });
    const start = performance.now();
    await turn(model, (call) => calls.push(call));
    const whole = performance.now() - start;
    const [first, second] = calls.map((call) => call.latencyMs ?? 0);
    expect(first).toBeGreaterThanOrEqual(115);
    expect(second).toBeGreaterThanOrEqual(35);
    // No wait counts twice, on a busy machine as well: both calls fit in the turn (each is rounded).
    expect(first + second).toBeLessThanOrEqual(whole + 2);
  });

  it('maps the cache writes beside the cache reads, per call and in the turn usage event', async () => {
    const calls: AiModelCall[] = [];
    const written = step([
      { type: 'text-start', id: 'w' },
      { type: 'text-delta', id: 'w', delta: 'ok' },
      { type: 'text-end', id: 'w' },
      {
        type: 'finish',
        usage: usageOf(22_000, 10, 0, 21_500),
        finishReason: { unified: 'stop', raw: 'end_turn' },
      },
    ]);
    const events = await turn(new MockLanguageModelV4({ doStream: written }), (call) =>
      calls.push(call)
    );
    expect(calls[0]).toMatchObject({
      inputTokens: 22_000,
      cachedTokens: 0,
      cacheWriteTokens: 21_500,
    });
    expect(events.find((e) => e.type === 'usage')).toEqual({
      type: 'usage',
      inputTokens: 22_000,
      outputTokens: 10,
      cacheReadTokens: 0,
      cacheWriteTokens: 21_500,
    });
    // control: a provider that reports no cache counts gets no cache fields
    const plain: AiModelCall[] = [];
    const plainEvents = await turn(new MockLanguageModelV4({ doStream: textStep() }), (call) =>
      plain.push(call)
    );
    expect(plain[0]?.cacheWriteTokens).toBeUndefined();
    expect(plainEvents.find((e) => e.type === 'usage')).toEqual({
      type: 'usage',
      inputTokens: 1400,
      outputTokens: 30,
    });
  });

  it('reports a provider failure as an error call and still ends the turn with an error event', async () => {
    const calls: AiModelCall[] = [];
    const model = new MockLanguageModelV4({
      doStream: () =>
        Promise.reject(
          new APICallError({
            message: 'rate limited',
            url: 'https://api.example.com',
            requestBodyValues: {},
            statusCode: 429,
          })
        ),
    });
    const events = await turn(model, (call) => calls.push(call));
    expect(events.some((e) => e.type === 'error')).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ outcome: 'error', inputTokens: 0, outputTokens: 0 });
  });

  it('a callback that throws never reaches the turn', async () => {
    const model = new MockLanguageModelV4({ doStream: [textStep()] });
    const events = await turn(model, () => {
      throw new Error('reporter down');
    });
    expect(
      events.filter((e) => e.type === 'text_delta').map((e) => (e as { text: string }).text)
    ).toEqual(['done']);
    expect(events.at(-1)).toMatchObject({ type: 'finish', reason: 'stop' });
  });
});

describe('turnUsage', () => {
  it('folds the calls into one report with no key, header or URL in it', () => {
    const usage = turnUsage('work', PROFILE, 'conv-1');
    expect(usage.report()).toBeUndefined();
    usage.take({
      model: 'claude-sonnet-4-5',
      inputTokens: 1,
      outputTokens: 2,
      latencyMs: 3,
      outcome: 'ok',
    });
    const report = usage.report();
    expect(report).toEqual({
      conversationId: 'conv-1',
      profile: 'work',
      provider: 'gateway.example.com',
      format: 'anthropic-messages',
      calls: [
        {
          model: 'claude-sonnet-4-5',
          inputTokens: 1,
          outputTokens: 2,
          latencyMs: 3,
          outcome: 'ok',
        },
      ],
    });
    const text = JSON.stringify(report);
    expect(text).not.toContain('sk-ant-secret');
    expect(text).not.toContain('account-123');
  });

  it('keeps the cache reads and writes of a call in the report', () => {
    const usage = turnUsage('work', PROFILE, 'conv-1');
    usage.take({
      model: 'claude-sonnet-4-5',
      inputTokens: 22_000,
      outputTokens: 10,
      cachedTokens: 20_000,
      cacheWriteTokens: 1800,
      latencyMs: 3,
      outcome: 'ok',
    });
    expect(usage.report()?.calls[0]).toMatchObject({
      cachedTokens: 20_000,
      cacheWriteTokens: 1800,
    });
  });

  it('names the provider by preset, the Rediacc tier, or the host', () => {
    expect(providerOf({ ...PROFILE, preset: 'deepseek' })).toBe('deepseek');
    expect(providerOf(buildRediaccProfile('standard'))).toBe('rediacc');
    expect(providerOf(PROFILE)).toBe('gateway.example.com');
  });

  it('caps a report at MAX_USAGE_CALLS and cleans names the account route would refuse', () => {
    const usage = turnUsage('my profile!', PROFILE, '-conv 1');
    for (let i = 0; i < MAX_USAGE_CALLS + 5; i++) {
      usage.take({
        model: 'org/model name',
        inputTokens: 1,
        outputTokens: 1,
        latencyMs: 1,
        outcome: 'ok',
      });
    }
    const report = usage.report() as AiUsageReport;
    expect(report.calls).toHaveLength(MAX_USAGE_CALLS);
    expect(report.profile).toBe('my-profile-');
    expect(report.conversationId).toBe('conv-1');
    expect(report.calls[0]?.model).toBe('org/model-name');
  });
});

const REPORT: AiUsageReport = {
  conversationId: 'conv-1',
  profile: 'work',
  provider: 'anthropic',
  format: 'anthropic-messages',
  calls: [{ model: 'm', inputTokens: 1, outputTokens: 1, latencyMs: 1, outcome: 'ok' }],
};

function capture(answers: Array<() => Response | Promise<Response>>) {
  const posted: { url: string; body: Record<string, unknown>; headers: Headers }[] = [];
  const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
    posted.push({
      url: String(url),
      body: JSON.parse(init?.body as string) as Record<string, unknown>,
      headers: new Headers(init?.headers),
    });
    const answer = answers[Math.min(posted.length - 1, answers.length - 1)];
    return await (answer as () => Response | Promise<Response>)();
  }) as typeof fetch;
  return { posted, fetchImpl };
}

describe('createAiUsageReporter', () => {
  it('posts the report with the executor token and the on-behalf-of token id', async () => {
    const { posted, fetchImpl } = capture([() => Response.json({ ok: true, recorded: 1 })]);
    const reporter = createAiUsageReporter({
      accountUrl: 'https://account.test/',
      executorToken: 'exec-token',
      fetchImpl,
      retryBaseMs: 0,
    });
    expect(await reporter.report(REPORT, 'tok-1')).toBe(true);
    expect(posted).toHaveLength(1);
    expect(posted[0]?.url).toBe('https://account.test/account/api/v1/console/ai/usage');
    expect(posted[0]?.headers.get('authorization')).toBe('Bearer exec-token');
    expect(posted[0]?.body).toEqual({ ...REPORT, onBehalfOfTokenId: 'tok-1' });
  });

  it('retries a 5xx and a network failure, then gives up and tells onFailure', async () => {
    const onFailure = vi.fn();
    const { posted, fetchImpl } = capture([
      () => new Response('down', { status: 503 }),
      () => Promise.reject(new TypeError('fetch failed')),
      () => new Response('still down', { status: 502 }),
    ]);
    const reporter = createAiUsageReporter({
      accountUrl: 'https://account.test',
      executorToken: 'exec-token',
      fetchImpl,
      onFailure,
      retryBaseMs: 0,
    });
    expect(await reporter.report(REPORT, 'tok-1')).toBe(false);
    expect(posted).toHaveLength(AI_USAGE_ATTEMPTS);
    expect(onFailure).toHaveBeenCalledWith(expect.stringContaining('502'), {
      conversationId: 'conv-1',
      calls: 1,
    });
  });

  it('does not retry a refusal, and an onFailure that throws never rejects', async () => {
    const { posted, fetchImpl } = capture([() => new Response('no', { status: 403 })]);
    const reporter = createAiUsageReporter({
      accountUrl: 'https://account.test',
      executorToken: 'exec-token',
      fetchImpl,
      onFailure: () => {
        throw new Error('logger down');
      },
      retryBaseMs: 0,
    });
    await expect(reporter.report(REPORT, 'tok-1')).resolves.toBe(false);
    expect(posted).toHaveLength(1);
  });
});

describe('AiTranscripts.usage', () => {
  const principal: SessionPrincipal = {
    userId: 'user-1',
    orgId: 'org-1',
    teamId: 'team-1',
    userEmail: 'u@example.com',
    orgRole: 'owner',
    tokenId: 'tok-1',
  };

  function recorder() {
    const usage = vi.fn(async () => true);
    const fake: AiRecorder = {
      record: async () => ({ messageId: 'm', delivered: true }),
      pendingConversations: () => 0,
      usage,
    };
    return { usage, transcripts: new AiTranscripts(fake) };
  }

  it('posts a report on behalf of the principal token, and nothing without calls or a token id', () => {
    const { usage, transcripts } = recorder();
    transcripts.usage(principal, REPORT);
    expect(usage).toHaveBeenCalledWith(REPORT, 'tok-1');
    transcripts.usage(principal, undefined);
    transcripts.usage({ ...principal, tokenId: undefined }, REPORT);
    expect(usage).toHaveBeenCalledTimes(1);
  });
});
