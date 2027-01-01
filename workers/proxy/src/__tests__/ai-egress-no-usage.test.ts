/**
 * An answer that began and names no usage we can read is booked with everything held for it, once, and never given
 * back: `commit` without a usage charges the whole reservation (credit-ledger-core.ts).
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

import { chat, messages, setup, valid } from './helpers/ai-egress-harness';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const event = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
const started = (usage?: unknown) => event({ type: 'message_start', message: { usage } });
const OPEN = event({ type: 'content_block_start', index: 0, content_block: { type: 'text' } });
const opened = (content_block: object) =>
  event({ type: 'content_block_start', index: 0, content_block });
const DELTA = { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'a' } };
const TEXT = `${OPEN}${event(DELTA)}`;
const ERROR = event({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } });
const WORD = event({ choices: [{ delta: { content: 'a' } }] });

/** What is booked for a call answered with these parts, whose stream then ends or breaks. */
async function booked(call: Request, parts: string[], end: 'closes' | 'breaks', type: string) {
  const run = setup({
    upstream: () => {
      let next = 0;
      return new Response(
        new ReadableStream({
          pull(controller) {
            const part = parts[next++];
            if (part !== undefined) controller.enqueue(new TextEncoder().encode(part));
            else if (end === 'closes') controller.close();
            else controller.error(new Error('cut'));
          },
        }),
        { headers: { 'content-type': type } }
      );
    },
  });
  await (await run.egress.fetch(call)).text().catch(() => undefined);
  await run.settle();
  expect(run.calls.releases).toHaveLength(0);
  expect(run.calls.commits).toHaveLength(1);
  return run.calls.commits[0]?.usage;
}

const SSE = 'text/event-stream';
const JSON_TYPE = 'application/json';

describe('an answer without a usage is booked in full', () => {
  it.each([
    [
      'cut in the middle of its first event',
      [started({ input_tokens: 9, output_tokens: 1 }).slice(0, 60)],
      'breaks',
    ],
    ['a start without a usage, then an error', [started(), TEXT, ERROR], 'closes'],
    ['a word nobody named as data', ['the answer\n\n'], 'closes'],
    ['an event nobody knows, then an error', [event({ type: 'new' }), ERROR], 'breaks'],
    ['a usage with other names', [started({ tokens_in: 9, tokens_out: 1 }), TEXT], 'closes'],
    ['counts that are words', [started({ input_tokens: '9', output_tokens: '1' }), TEXT], 'closes'],
    ['a count below zero', [started({ input_tokens: -9, output_tokens: 1 }), TEXT], 'closes'],
    [
      'a prompt of no tokens, which no call has',
      [
        started({ input_tokens: 0, output_tokens: 0 }),
        TEXT,
        event({ type: 'message_delta', delta: {}, usage: { output_tokens: 0 } }),
      ],
      'closes',
    ],
    [
      'events nobody knows',
      [event({ type: 'new_start', cost: 1 }), event([1]), event(null)],
      'closes',
    ],
    ['no JSON', ['data: hello\n\n'], 'closes'],
  ] as const)('Messages stream: %s', async (_what, parts, end) => {
    expect(await booked(messages({ stream: true }), [...parts], end, SSE)).toBeUndefined();
  });

  it.each([
    ['cut after a word', [WORD], 'breaks'],
    ['ended without its usage chunk', [WORD, 'data: [DONE]\n\n'], 'closes'],
    ['an error after a word', [WORD, event({ error: { message: 'gone' } })], 'closes'],
    [
      'a usage of zeros after a word',
      [WORD, event({ choices: [], usage: { prompt_tokens: 0, completion_tokens: 0 } })],
      'closes',
    ],
    [
      'a usage with a word for a count',
      [WORD, event({ usage: { prompt_tokens: 'x', completion_tokens: 1 } })],
      'closes',
    ],
  ] as const)('chat stream: %s', async (_what, parts, end) => {
    expect(await booked(chat(valid({ stream: true })), [...parts], end, SSE)).toBeUndefined();
  });

  it.each([
    '',
    'not json',
    '[]',
    'null',
    '{}',
    '{"type":"message","content":[]}',
    '{"choices":[],"usage":7}',
  ])('whole answer: %j', async (text) => {
    expect(await booked(messages(), [text], 'closes', JSON_TYPE)).toBeUndefined();
    expect(await booked(chat(valid()), [text], 'closes', JSON_TYPE)).toBeUndefined();
  });
});

describe('an answer cut after the provider named its prompt', () => {
  it.each([
    ['breaks', [TEXT]],
    ['closes', [TEXT, ERROR]],
  ] as const)(
    'is booked with that prompt and the little it had streamed (%s)',
    async (end, more) => {
      const parts = [started({ input_tokens: 40, output_tokens: 1 }), ...more];
      expect(await booked(messages({ stream: true }), parts, end, SSE)).toEqual({
        promptTokens: 40,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        completionTokens: 1,
        stopped: 'broken',
      });
    }
  );
});

describe('a stream that broke off before anybody could read an answer', () => {
  const INPUT = { promptTokens: expect.any(Number), completionTokens: 0, stopped: 'broken' };

  it.each([
    ['cut before its first event', [], 'breaks'],
    ['ended before its first event', [], 'closes'],
    ['an error as its first event', [ERROR], 'closes'],
    [
      'a start without a usage, a ping, a block without a text and an error',
      [`event: message_start\n${started()}`, ': ping\n\n', event({ type: 'ping' }), OPEN, ERROR],
      'breaks',
    ],
  ] as const)('is booked with its input part alone: Messages, %s', async (_what, parts, end) => {
    const usage = await booked(messages({ stream: true }), [...parts], end, SSE);
    expect(usage).toEqual(INPUT);
    expect(usage?.promptTokens).toBeGreaterThan(0);
  });

  it.each([
    ['cut before its first chunk', [], 'breaks'],
    ['a role without a word', [event({ choices: [{ delta: { role: 'assistant' } }] })], 'breaks'],
    ['an error as its first chunk', [event({ error: { message: 'gone' } })], 'closes'],
  ] as const)('is booked with its input part alone: chat, %s', async (_what, parts, end) => {
    expect(await booked(chat(valid({ stream: true })), [...parts], end, SSE)).toEqual(INPUT);
  });

  it.each([
    ['content went out', [started(), TEXT]],
    ['a part came whose block had not opened', [event(DELTA)]],
    [
      'a block opened with a text',
      [event({ type: 'content_block_start', content_block: { type: 'text', text: 'a' } })],
    ],
    [
      'a tool was named',
      [event({ type: 'content_block_start', content_block: { type: 'tool_use', name: 'a' } })],
    ],
    [
      'the first event held the answer',
      [event({ type: 'message_start', message: { content: [{ type: 'text', text: 'a' }] } })],
    ],
    ['thinking had opened its block', [opened({ type: 'thinking', thinking: '', signature: '' })]],
    ['redacted thinking had', [opened({ type: 'redacted_thinking' })]],
    ['a block of a kind nobody knows had', [opened({ type: 'new' })]],
    ['a ping said something', [event({ type: 'ping', text: 'a' })]],
    [
      'a part was a kind nobody knows',
      [event({ type: 'content_block_delta', delta: { type: 'new' } })],
    ],
    ['an event was cut in the middle', [event(DELTA).slice(0, -6)]],
    ['a comment said something', [': the answer\n\n']],
    ['the name of an event said something', ['event: the answer\n\n']],
  ])('control: is booked in full when %s', async (_what, parts) => {
    expect(await booked(messages({ stream: true }), parts, 'breaks', SSE)).toBeUndefined();
  });

  it.each([
    ['a word under `text`', { choices: [{ text: 'a' }] }],
    ['a word under a name we do not know', { choices: [{ delta: { thoughts: 'a' } }] }],
    ['a whole message', { choices: [{ message: { content: 'a' } }] }],
    ['a word beside the choices', { response: 'a' }],
    ['a word beside a role', { choices: [{ delta: { role: 'assistant', content: 'a' } }] }],
    ['choices that are no list', { choices: 'a' }],
  ])('control: is booked in full when a chat chunk brings %s', async (_what, chunk) => {
    const call = chat(valid({ stream: true }));
    expect(await booked(call, [event(chunk)], 'breaks', SSE)).toBeUndefined();
  });

  it.each([
    ['whose text went out', ['{"type":"message","content":[{"type":"text","text":"the answer"']],
    ['before its first byte', []],
  ])(
    'control: is booked in full when it is no stream but a body that was cut %s',
    async (_what, parts) => {
      expect(await booked(messages(), parts, 'breaks', JSON_TYPE)).toBeUndefined();
    }
  );
});
