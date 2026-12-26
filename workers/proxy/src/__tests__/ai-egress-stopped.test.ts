/** A Messages stream the reader stops: booked at once with what it had streamed, not with all it was allowed. */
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
import { messages, setup } from './helpers/ai-egress-harness';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const start = (output_tokens = 1) => ({
  type: 'message_start',
  message: { usage: { input_tokens: 40, cache_read_input_tokens: 3000, output_tokens } },
});
const PROMPT = { promptTokens: 3_040, cacheReadTokens: 3_000, cacheWriteTokens: 0 };
const delta = (part: object) => ({ type: 'content_block_delta', index: 0, delta: part });
const text = (words: string) => delta({ type: 'text_delta', text: words });
const block = (type: string) => ({
  type: 'content_block_start',
  index: 0,
  content_block: { type },
});
const input = (json: string) => delta({ type: 'input_json_delta', partial_json: json });
const thinking = (shown: string, estimated_tokens?: unknown) =>
  delta({ type: 'thinking_delta', thinking: shown, estimated_tokens });
const END = { type: 'message_delta', delta: {}, usage: { output_tokens: 7 } };
/** Two sentences of a German answer. */
const SENTENCES =
  'Die drei Maschinen sind erreichbar. Auf der ersten läuft das Backup noch, die beiden anderen sind seit 02:00 fertig.';

/** What is booked, right after the stop, for a stream that brought `events` and had more to come. */
async function stopped(events: object[], maxTokens = 4_096) {
  const cut = vi.fn();
  const run = setup({
    reserve: ({ reservationId }) => ({
      ok: true,
      reservationId,
      credits: 178,
      maxTokens,
      priceVersion: 1,
    }),
    upstream: () =>
      new Response(
        new ReadableStream({
          start(controller) {
            for (const event of events) {
              const line = `data: ${JSON.stringify(event)}\n\n`;
              controller.enqueue(new TextEncoder().encode(line));
            }
          },
          cancel: cut,
        }),
        { headers: { 'content-type': 'text/event-stream' } }
      ),
  });
  const response = await run.egress.fetch(messages({ stream: true }));
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  for (const _event of events) await reader.read();
  await reader.cancel();
  await run.settle();
  // The provider's stream is cut with it, and the call is settled once.
  expect(cut).toHaveBeenCalledTimes(1);
  expect(run.calls.commits).toHaveLength(1);
  expect(run.calls.releases).toHaveLength(0);
  return run.calls.commits[0]?.usage;
}

describe('a stopped answer', () => {
  it('costs its two sentences and the margin, not the 4,096 tokens it was allowed', async () => {
    const [first, second] = [SENTENCES.slice(0, 40), SENTENCES.slice(40)];
    const usage = await stopped([start(), block('text'), text(first), text(second)]);
    const bytes = new TextEncoder().encode(SENTENCES).byteLength;
    expect(usage).toEqual({
      ...PROMPT,
      completionTokens: estimateInputTokens(bytes) + CUT_MARGIN_TOKENS,
      stopped: 'counted',
    });
    expect(usage?.completionTokens).toBeLessThan(200);
  });

  it('costs the input it wrote for a tool', async () => {
    const usage = await stopped([start(), input('{"name":'), input('"web"}')]);
    expect(usage?.completionTokens).toBe(estimateInputTokens(14) + CUT_MARGIN_TOKENS);
  });

  it('costs all it was allowed when it had thought and nobody said how much, however little it wrote', async () => {
    const thought = [
      block('thinking'),
      thinking(''),
      delta({ type: 'signature_delta', signature: 'abc' }),
    ];
    const cap = { ...PROMPT, completionTokens: 4_096, stopped: 'capped' };
    // Two sentences after the thinking, a stop in the middle of it, a summary, a redacted block.
    expect(await stopped([start(), ...thought, block('text'), text(SENTENCES)])).toEqual(cap);
    expect(await stopped([start(), block('thinking'), thinking('')])).toEqual(cap);
    expect(await stopped([start(), block('thinking'), thinking('a summary')])).toEqual(cap);
    expect(await stopped([start(), block('redacted_thinking'), block('text'), text('a')])).toEqual(
      cap
    );
  });

  it('costs the thinking the provider estimates, shown or not', async () => {
    const hidden = [
      start(),
      block('thinking'),
      thinking('', 150),
      thinking('', null),
      thinking('', 250),
    ];
    expect((await stopped(hidden))?.completionTokens).toBe(400 + CUT_MARGIN_TOKENS);
    const shown = [
      start(),
      block('thinking'),
      thinking('a summary', 150),
      block('text'),
      text('abc'),
    ];
    expect((await stopped(shown))?.completionTokens).toBe(
      150 + estimateInputTokens(3) + CUT_MARGIN_TOKENS
    );
  });

  it('costs all it was allowed when an estimate is no count, or measures one block of two', async () => {
    for (const estimate of [undefined, null, 0, -5, 1.5, '900']) {
      const usage = await stopped([start(), block('thinking'), thinking('', estimate)]);
      expect(usage?.completionTokens).toBe(4_096);
    }
    const two = [block('thinking'), thinking(''), block('thinking'), thinking('', 150)];
    expect((await stopped([start(), ...two]))?.completionTokens).toBe(4_096);
  });

  it('costs the margin alone right after the first event', async () => {
    expect((await stopped([start()]))?.completionTokens).toBe(CUT_MARGIN_TOKENS);
  });

  it('never costs less than the provider had reported, nor more than the cap', async () => {
    expect((await stopped([start(300), text('abc')]))?.completionTokens).toBe(300);
    expect((await stopped([start(), text('a'.repeat(9_000))], 512))?.completionTokens).toBe(512);
    expect(
      (await stopped([start(), block('thinking'), thinking('', 9_000)], 512))?.completionTokens
    ).toBe(512);
  });

  it('control: costs what the provider counted when that had come before the stop', async () => {
    const usage = await stopped([start(), text(SENTENCES), END]);
    expect(usage).toEqual({ ...PROMPT, completionTokens: 7 });
  });

  it('that is told by the signal of its caller costs the same and is no failure of the provider', async () => {
    const caller = new AbortController();
    const run = setup({
      upstream: () =>
        new Response(
          new ReadableStream({
            start(controller) {
              for (const event of [start(), text(SENTENCES)]) {
                const line = `data: ${JSON.stringify(event)}\n\n`;
                controller.enqueue(new TextEncoder().encode(line));
              }
            },
          }),
          { headers: { 'content-type': 'text/event-stream' } }
        ),
    });
    const call = new Request(messages({ stream: true }), { signal: caller.signal });
    const response = await run.egress.fetch(call);
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    await reader.read();
    await reader.read();
    caller.abort();
    await expect(reader.read()).rejects.toThrow('the caller has gone');
    await run.settle();
    const bytes = new TextEncoder().encode(SENTENCES).byteLength;
    expect(run.calls.commits.map((c) => c.usage)).toEqual([
      {
        ...PROMPT,
        completionTokens: estimateInputTokens(bytes) + CUT_MARGIN_TOKENS,
        stopped: 'counted',
      },
    ]);
    expect(run.calls.reports).toEqual([]);
  });
});

describe('an answer stopped before its first event', () => {
  /** A stream whose head is there and whose first events come `ms` after the stop, or never. */
  async function stoppedEarly(events: object[], ms = 3_000, bySignal = false) {
    vi.useFakeTimers();
    const caller = new AbortController();
    const cut = vi.fn();
    let body!: ReadableStreamDefaultController<Uint8Array>;
    const run = setup({
      upstream: () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              body = controller;
            },
            cancel: cut,
          }),
          { headers: { 'content-type': 'text/event-stream' } }
        ),
    });
    const call = new Request(messages({ stream: true }), { signal: caller.signal });
    const response = await run.egress.fetch(call);
    if (bySignal) caller.abort();
    else void response.body?.cancel();
    await vi.advanceTimersByTimeAsync(ms);
    expect(run.calls.commits).toHaveLength(0);
    for (const event of events) {
      body.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
    }
    await vi.advanceTimersByTimeAsync(GONE_WAIT_MS);
    await run.settle();
    expect(cut).toHaveBeenCalledTimes(1);
    expect(run.calls.commits).toHaveLength(1);
    expect(run.calls.releases).toHaveLength(0);
    expect(run.calls.reports).toEqual([]);
    return { usage: run.calls.commits[0]?.usage, bytes: run.calls.reserves[0]?.request.bodyBytes };
  }

  it.each([
    ['its reader', false],
    ['the signal of its caller', true],
  ])('by %s waits for the usage and costs that prompt and the margin', async (_by, bySignal) => {
    const { usage } = await stoppedEarly([start()], 3_000, bySignal);
    expect(usage).toEqual({ ...PROMPT, completionTokens: CUT_MARGIN_TOKENS, stopped: 'counted' });
  });

  it('costs all that was held when thinking had begun and no usage was named', async () => {
    const unnamed = { type: 'message_start', message: {} };
    const { usage } = await stoppedEarly([unnamed, block('thinking')]);
    expect(usage).toBeUndefined();
  });

  it('costs its input part and the margin when no usage comes in time', async () => {
    const { usage, bytes } = await stoppedEarly([{ type: 'ping' }]);
    expect(usage).toEqual({
      promptTokens: estimateInputTokens(bytes ?? 0),
      completionTokens: CUT_MARGIN_TOKENS,
      stopped: 'counted',
    });
  });
});

describe('an answer that breaks off on its own', () => {
  /** A stream that brings one of `events` for each part asked of it, and then ends so. */
  function answer(events: object[], end: 'closes' | 'breaks'): Response {
    let next = 0;
    const pull = (controller: ReadableStreamDefaultController<Uint8Array>) => {
      const event = events[next++];
      if (event) {
        controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
      } else if (end === 'closes') controller.close();
      else controller.error(new Error('cut'));
    };
    const headers = { 'content-type': 'text/event-stream' };
    return new Response(new ReadableStream({ pull }, { highWaterMark: 0 }), { headers });
  }

  /** What is booked for a stream that brings `events`, whose reader takes `wait(n)` milliseconds before part n, and that then ends so. */
  async function broken(
    events: object[],
    end: 'closes' | 'breaks' = 'breaks',
    wait: (part: number) => number = () => 0
  ) {
    let now = 1_800_000_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const run = setup({ upstream: () => answer(events, end) });
    const response = await run.egress.fetch(messages({ stream: true }));
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    try {
      for (let part = 0, done = false; !done; part += 1) {
        // The body asks for one part ahead of its reader; that one is there before the reader is slow.
        await new Promise((resolve) => setTimeout(resolve, 0));
        now += wait(part);
        ({ done } = await reader.read());
      }
    } catch {
      // It broke, which is what the test is about.
    }
    await run.settle();
    expect(run.calls.commits).toHaveLength(1);
    return run.calls.commits[0]?.usage;
  }
  const ERROR = { type: 'error', error: { type: 'overloaded_error', message: 'x' } };
  const written = estimateInputTokens(new TextEncoder().encode(SENTENCES).byteLength);

  it.each([
    ['the connection is lost', [], 'breaks'],
    ['the provider sends an error', [ERROR], 'closes'],
    ['the stream just ends', [], 'closes'],
  ] as const)('costs what it had streamed and nothing more when %s', async (_why, more, end) => {
    const events = [start(), block('text'), text(SENTENCES), ...more];
    expect(await broken(events, end)).toEqual({
      ...PROMPT,
      completionTokens: written,
      stopped: 'broken',
    });
  });

  it('costs its whole cap after thinking nobody measured, for the night to lower, else the estimate', async () => {
    const hidden = [start(), block('thinking'), thinking(''), block('text'), text(SENTENCES)];
    expect(await broken(hidden)).toMatchObject({
      completionTokens: 512,
      stopped: 'broken-capped',
    });
    const estimated = [start(), block('thinking'), thinking('', 150)];
    expect(await broken(estimated)).toMatchObject({ completionTokens: 150, stopped: 'broken' });
  });

  it('is booked as a stopped one when its reader had let it wait, who could break it that way', async () => {
    const plain = [start(), block('text'), text(SENTENCES)];
    expect(await broken(plain, 'breaks', () => 10_000)).toMatchObject({
      completionTokens: written + CUT_MARGIN_TOKENS,
      stopped: 'counted',
    });
    const thought = [start(), block('thinking'), thinking('')];
    expect(await broken(thought, 'breaks', () => 10_000)).toMatchObject({
      completionTokens: 512,
      stopped: 'capped',
    });
    // Control: a reader who is a little slow is not one who waits.
    expect(await broken(plain, 'breaks', () => 2_000)).toMatchObject({ stopped: 'broken' });
  });

  it('is one that broke when its reader had let it wait and then read on', async () => {
    const onlyBefore = (stalled: number) => (part: number) => (part === stalled ? 60_000 : 0);
    const plain = [start(), block('text'), text(SENTENCES), text('a')];
    expect(await broken(plain, 'breaks', onlyBefore(1))).toMatchObject({ stopped: 'broken' });
    const thought = [start(), block('thinking'), thinking(''), block('text'), text(SENTENCES)];
    expect(await broken(thought, 'breaks', onlyBefore(1))).toMatchObject({
      stopped: 'broken-capped',
    });
    // Control: the wait is the last thing before the break.
    expect(await broken(plain, 'breaks', onlyBefore(3))).toMatchObject({ stopped: 'counted' });
  });

  it('costs its cap for thinking whose block nobody saw open', async () => {
    expect(await broken([start(), thinking('')])).toMatchObject({ stopped: 'broken-capped' });
  });

  it('control: costs what the provider counted when the final counts had come', async () => {
    expect(await broken([start(), text(SENTENCES), END])).toEqual({
      ...PROMPT,
      completionTokens: 7,
    });
  });
});
