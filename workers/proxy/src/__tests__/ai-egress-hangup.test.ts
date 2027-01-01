/** A caller that hangs up before its answer begins (ai-egress-hangup.ts): what the provider reports is booked, never nothing. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  WorkerEntrypoint: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown
    ) {}
  },
}));

import { estimateInputTokens } from '../../../../packages/shared/src/ai-credits/index.js';
import { CUT_MARGIN_TOKENS } from '../ai-egress-answer';
import { GONE_WAIT_MS } from '../ai-egress-hangup';
import { chat, messages, setup, valid } from './helpers/ai-egress-harness';

const START =
  'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":40,"cache_read_input_tokens":3000,"output_tokens":1}}}\n\n';
const BLOCK =
  'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n';

const WORD =
  'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"a"}}\n\n';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A call whose caller hangs up at once, and whose provider answers `ms` later, or never. */
async function givenUp(call: Request, answer?: () => Response, ms = 3_000) {
  const caller = new AbortController();
  let sent: AbortSignal | undefined;
  const run = setup({
    upstream: (request) => {
      sent = request.signal;
      caller.abort();
      return new Promise<Response>((resolve, reject) => {
        request.signal.addEventListener('abort', () => reject(new Error('aborted')));
        if (answer) setTimeout(() => resolve(answer()), ms);
      });
    },
  });
  const response = await run.egress.fetch(new Request(call, { signal: caller.signal }));
  expect(response.status).toBe(502);
  expect(sent?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(GONE_WAIT_MS + 1);
  await run.settle();
  expect(run.calls.commits.length + run.calls.releases.length).toBe(1);
  return { ...run.calls, cut: () => sent?.aborted };
}

const stream = (parts: string[], cancel?: () => void) =>
  new Response(
    new ReadableStream({
      start(controller) {
        for (const part of parts) controller.enqueue(new TextEncoder().encode(part));
      },
      ...(cancel ? { cancel } : {}),
    }),
    { headers: { 'content-type': 'text/event-stream' } }
  );

describe('a call given up before its answer began', () => {
  it.each([
    ['in one part', [START, BLOCK]],
    [
      'cut in the word',
      [START.slice(0, START.indexOf('usage') + 2), START.slice(START.indexOf('usage') + 2), BLOCK],
    ],
    [
      'cut in the numbers',
      [START.slice(0, START.indexOf('3000')), START.slice(START.indexOf('3000')), BLOCK],
    ],
  ])('is booked with the prompt the provider reports, %s, and is cut then', async (_how, parts) => {
    const cancel = vi.fn();
    const calls = await givenUp(messages({ stream: true }), () => stream(parts, cancel));
    expect(calls.commits[0]?.usage).toEqual({
      promptTokens: 3_040,
      cacheReadTokens: 3_000,
      cacheWriteTokens: 0,
      completionTokens: CUT_MARGIN_TOKENS,
      stopped: 'counted',
    });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(calls.cut()).toBe(true);
  });

  it('is booked with its whole usage where that comes at the end', async () => {
    const calls = await givenUp(chat(valid()), () =>
      Response.json({ choices: [], usage: { prompt_tokens: 12, completion_tokens: 34 } })
    );
    expect(calls.commits[0]?.usage).toEqual({ promptTokens: 12, completionTokens: 34 });
  });

  it('is booked with its input part when no answer comes in time, and is cut', async () => {
    const calls = await givenUp(messages({ stream: true }));
    const bytes = calls.reserves[0]?.request.bodyBytes ?? 0;
    expect(bytes).toBeGreaterThan(0);
    expect(calls.commits[0]?.usage).toEqual({
      promptTokens: estimateInputTokens(bytes),
      completionTokens: 0,
    });
    expect(calls.cut()).toBe(true);
  });

  it('is booked in full when an answer began and named no usage in time', async () => {
    const calls = await givenUp(messages({ stream: true }), () => stream([BLOCK, WORD]));
    expect(calls.commits).toHaveLength(1);
    expect(calls.commits[0]).not.toHaveProperty('usage');
  });

  it('costs nothing when the provider refused it', async () => {
    const calls = await givenUp(messages({ stream: true }), () =>
      Response.json({ type: 'error', error: { type: 'overloaded_error' } }, { status: 529 })
    );
    expect(calls.releases).toHaveLength(1);
  });
});
