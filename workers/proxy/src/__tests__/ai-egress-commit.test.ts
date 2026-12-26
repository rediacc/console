/**
 * `AiEgress` commit and release (agent/plans/PLAN-console-ai-credits.md D6, D7): the usage commit, the abort release and the `ai.internal` intercept registered beside `account.internal`. The allowlist, reserve and forward cases are in ai-egress.test.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  WorkerEntrypoint: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown
    ) {}
  },
}));

import { AI_EGRESS_HOST, registerEgress } from '../org-executor-support';
import { chat, codeOf, ORG, setup, valid } from './helpers/ai-egress-harness';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AiEgress commit and release', () => {
  it('commits the usage of a JSON answer once and returns the answer untouched', async () => {
    const { egress, calls, settle } = setup();
    const response = await egress.fetch(chat(valid()));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      choices: [],
      usage: { prompt_tokens: 12, completion_tokens: 34 },
    });
    await settle();
    expect(calls.commits).toHaveLength(1);
    expect(calls.commits[0]).toMatchObject({
      orgId: ORG,
      usage: { promptTokens: 12, completionTokens: 34 },
    });
    expect(calls.releases).toHaveLength(0);
  });

  it('commits the prompt cache reads and writes a stream reported', async () => {
    const { egress, calls, settle } = setup({
      upstream: () =>
        new Response(
          'data: {"choices":[],"usage":{"prompt_tokens":900,"completion_tokens":9,"prompt_tokens_details":{"cached_tokens":800,"cache_write_tokens":50}}}\n\ndata: [DONE]\n\n',
          { status: 200, headers: { 'content-type': 'text/event-stream' } }
        ),
    });
    await (await egress.fetch(chat(valid({ stream: true })))).text();
    await settle();
    expect(calls.commits[0]?.usage).toEqual({
      promptTokens: 900,
      completionTokens: 9,
      cacheReadTokens: 800,
      cacheWriteTokens: 50,
    });
  });

  it('control: a fractional cache count is dropped, the prompt tokens still committed', async () => {
    const { egress, calls, settle } = setup({
      upstream: () =>
        Response.json({
          choices: [],
          usage: {
            prompt_tokens: 9,
            completion_tokens: 1,
            prompt_tokens_details: { cached_tokens: 1.5 },
          },
        }),
    });
    await (await egress.fetch(chat(valid()))).text();
    await settle();
    expect(calls.commits[0]?.usage).toEqual({ promptTokens: 9, completionTokens: 1 });
  });
  it('commits in full (usage dropped) when a JSON answer outgrows the usage buffer, and passes it through whole', async () => {
    const filler = 'x'.repeat(4 * 1024 * 1024 + 1024);
    const answer = JSON.stringify({
      choices: [{ message: { content: filler } }],
      usage: { prompt_tokens: 5, completion_tokens: 6 },
    });
    const { egress, calls, settle } = setup({
      upstream: () => new Response(answer, { headers: { 'content-type': 'application/json' } }),
    });
    const response = await egress.fetch(chat(valid()));
    expect((await response.text()).length).toBe(answer.length);
    await settle();
    expect(calls.commits).toHaveLength(1);
    expect(calls.commits[0]).not.toHaveProperty('usage');
    expect(calls.releases).toHaveLength(0);
  });

  const sse = (lines: string[]) =>
    new Response(`${lines.join('\n\n')}\n\n`, {
      headers: { 'content-type': 'text/event-stream' },
    });

  it('commits the last usage chunk of a stream, split across reads', async () => {
    const encoder = new TextEncoder();
    const text =
      'data: {"choices":[{"delta":{"content":"a"}}]}\n\n' +
      'data: {"choices":[],"usage":{"prompt_tokens":7,"completion_tokens":9}}\n\n' +
      'data: [DONE]\n\n';
    const bytes = encoder.encode(text);
    const cut = 70;
    const { egress, calls, settle } = setup({
      upstream: () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(bytes.slice(0, cut));
              controller.enqueue(bytes.slice(cut));
              controller.close();
            },
          }),
          { headers: { 'content-type': 'text/event-stream' } }
        ),
    });
    const response = await egress.fetch(chat(valid({ stream: true })));
    expect(await response.text()).toBe(text);
    await settle();
    expect(calls.commits).toHaveLength(1);
    expect(calls.commits[0]?.usage).toEqual({ promptTokens: 7, completionTokens: 9 });
  });

  it('charges nothing for a call the model declined before any output, streamed or not', async () => {
    const usage = '"usage":{"prompt_tokens":412,"completion_tokens":0}';
    const choice = '"choices":[{"index":0,"delta":{},"finish_reason":"content_filter"}]';
    for (const upstream of [
      () => sse([`data: {${choice}}`, `data: {"choices":[],${usage}}`, 'data: [DONE]']),
      () =>
        new Response(`{${choice},${usage}}`, { headers: { 'content-type': 'application/json' } }),
      // No usage reported at all.
      () => sse([`data: {${choice}}`, 'data: [DONE]']),
      () => new Response(`{${choice}}`, { headers: { 'content-type': 'application/json' } }),
    ]) {
      const { egress, calls, settle } = setup({ upstream });
      await (await egress.fetch(chat(valid({ stream: true })))).text();
      await settle();
      expect(calls.commits.map((c) => c.usage)).toEqual([
        { promptTokens: 0, completionTokens: 0, declined: true },
      ]);
      expect(calls.releases).toHaveLength(0);
    }
  });

  it('control: a call declined partway, or finished with no text, is booked as reported', async () => {
    for (const [reason, completion] of [
      ['content_filter', 20],
      ['stop', 0],
    ]) {
      const { egress, calls, settle } = setup({
        upstream: () =>
          sse([
            `data: {"choices":[{"delta":{},"finish_reason":"${reason}"}]}`,
            `data: {"choices":[],"usage":{"prompt_tokens":412,"completion_tokens":${completion}}}`,
          ]),
      });
      await (await egress.fetch(chat(valid({ stream: true })))).text();
      await settle();
      expect(calls.commits[0]?.usage).toEqual({
        promptTokens: 412,
        completionTokens: completion,
      });
    }
  });

  it('control: a call declined after some text and without usage is booked in full', async () => {
    const { egress, calls, settle } = setup({
      upstream: () =>
        sse([
          'data: {"choices":[{"delta":{"content":"a"}}]}',
          'data: {"choices":[{"delta":{},"finish_reason":"content_filter"}]}',
        ]),
    });
    await (await egress.fetch(chat(valid({ stream: true })))).text();
    await settle();
    expect(calls.commits).toHaveLength(1);
    expect(calls.commits[0]).not.toHaveProperty('usage');
  });

  it('commits in full (no usage) when a stream ends without a usage chunk', async () => {
    const { egress, calls, settle } = setup({
      upstream: () => sse(['data: {"choices":[{"delta":{"content":"a"}}]}', 'data: [DONE]']),
    });
    await (await egress.fetch(chat(valid({ stream: true })))).text();
    await settle();
    expect(calls.commits).toHaveLength(1);
    expect(calls.commits[0]).not.toHaveProperty('usage');
  });

  it('commits once with the usage seen so far when the container cancels the stream', async () => {
    const encoder = new TextEncoder();
    const { egress, calls, settle } = setup({
      upstream: () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(
                encoder.encode(
                  'data: {"choices":[],"usage":{"prompt_tokens":3,"completion_tokens":1}}\n\n'
                )
              );
            },
          }),
          { headers: { 'content-type': 'text/event-stream' } }
        ),
    });
    const response = await egress.fetch(chat(valid({ stream: true })));
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    await reader.read();
    await reader.cancel();
    await settle();
    expect(calls.commits).toHaveLength(1);
    expect(calls.commits[0]?.usage).toEqual({ promptTokens: 3, completionTokens: 1 });
  });

  it('cuts the answer of the gateway when the signal of its caller is aborted', async () => {
    const cut = vi.fn();
    const usage =
      '{"choices":[{"delta":{"content":"a"}}],"usage":{"prompt_tokens":3,"completion_tokens":1}}';
    const { egress, calls, settle } = setup({
      upstream: () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(`data: ${usage}\n\n`));
            },
            cancel: cut,
          }),
          { headers: { 'content-type': 'text/event-stream' } }
        ),
    });
    const controller = new AbortController();
    const response = await egress.fetch(
      new Request(chat(valid({ stream: true })), { signal: controller.signal })
    );
    await (response.body as ReadableStream<Uint8Array>).getReader().read();
    controller.abort();
    await settle();
    expect(cut).toHaveBeenCalledTimes(1);
    expect(calls.commits.map((c) => c.usage)).toEqual([{ promptTokens: 3, completionTokens: 1 }]);
  });

  it('releases the reservation and answers 502 when the gateway cannot be reached', async () => {
    const { egress, calls, settle } = setup({
      upstream: () => Promise.reject(new Error('connect failed')),
    });
    const response = await egress.fetch(chat(valid()));
    expect(response.status).toBe(502);
    expect(await codeOf(response)).toBe('upstream-unreachable');
    await settle();
    expect(calls.releases).toHaveLength(1);
    expect(calls.commits).toHaveLength(0);
  });

  it('releases the reservation and passes a gateway error status through', async () => {
    const { egress, calls, settle } = setup({
      upstream: () => new Response('{"error":"rate"}', { status: 429 }),
    });
    const response = await egress.fetch(chat(valid()));
    expect(response.status).toBe(429);
    await settle();
    expect(calls.releases).toHaveLength(1);
    expect(calls.commits).toHaveLength(0);
  });
});

describe('the ai.internal intercept', () => {
  function intercepts(exported: Record<string, unknown>) {
    const registered: { host: string; binding: unknown }[] = [];
    const container = {
      interceptOutboundHttp: (host: string, binding: unknown) => {
        registered.push({ host, binding });
        return Promise.resolve();
      },
    };
    const ctx = { id: { toString: () => 'id:x' }, exports: exported };
    return { registered, run: () => registerEgress(ctx as never, container as never, ORG, 0) };
  }

  it('registers ai.internal to AiEgress beside account.internal, with the same props', async () => {
    const account = vi.fn((options: { props: unknown }) => ({ via: 'account', ...options }));
    const ai = vi.fn((options: { props: unknown }) => ({ via: 'ai', ...options }));
    const { registered, run } = intercepts({ AccountEgress: account, AiEgress: ai });
    await run();
    expect(registered.map((entry) => entry.host).sort((a, b) => a.localeCompare(b))).toEqual([
      'account.internal',
      AI_EGRESS_HOST,
    ]);
    expect(AI_EGRESS_HOST).toBe('ai.internal');
    const props = { orgId: ORG, placement: 0, containerId: 'id:x' };
    expect(account).toHaveBeenCalledWith({ props });
    expect(ai).toHaveBeenCalledWith({ props });
  });

  it('still fails the start when AccountEgress is missing', async () => {
    const { run } = intercepts({ AiEgress: vi.fn() });
    await expect(run()).rejects.toThrow('egress-entrypoint-missing');
  });
});
