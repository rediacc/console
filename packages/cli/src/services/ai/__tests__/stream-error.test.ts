/**
 * A provider that reports an error inside its answer, after a 200 (Anthropic's `error` event, `overloaded_error`
 * for one). The turn ended with the error and then a `finish`, so the page took half an answer for a whole one,
 * and the usage report told the one call twice: failed, and then as an empty success.
 */
import { createAnthropic } from '@ai-sdk/anthropic';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { APICallError, type LanguageModel } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { runAiTurn } from '../loop.js';
import type { AiModelCall } from '../usage.js';

const event = (type: string, data: object) =>
  `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const START =
  event('message_start', {
    message: {
      id: 'm',
      type: 'message',
      role: 'assistant',
      model: 'claude-sonnet-5-6',
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 18, output_tokens: 4 },
    },
  }) +
  event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }) +
  event('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Half an' } });
const OVERLOADED = event('error', { error: { type: 'overloaded_error', message: 'Overloaded' } });
const END =
  event('content_block_stop', { index: 0 }) +
  event('message_delta', {
    delta: { stop_reason: 'end_turn', stop_sequence: null },
    usage: { output_tokens: 6 },
  }) +
  event('message_stop', {});

// The SDK logs a stream error by itself; the tests read it from the events.
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

function turn(body: string) {
  const answer = () =>
    Promise.resolve(
      new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
    );
  return told(createAnthropic({ apiKey: 'test', fetch: answer })('claude-sonnet-5-6'));
}

/** What a turn on `model` tells the page and the usage report. */
async function told(model: LanguageModel, provider?: { name: string; ours: boolean }) {
  const events: AiEvent[] = [];
  const calls: AiModelCall[] = [];
  await runAiTurn({
    model,
    tools: {},
    messages: [{ role: 'user', content: 'hello' }],
    emit: (e) => events.push(e),
    issueApproval: () => 'token',
    onModelCall: (call) => calls.push(call),
    ...(provider && { provider }),
  });
  const said = events.flatMap((e) => (e.type === 'error' ? [e.message] : []));
  return { events, types: events.map((e) => e.type), calls: calls.map((c) => c.outcome), said };
}

it('ends a turn with the error of its stream, so half an answer is not taken for a whole one', async () => {
  const { types } = await turn(START + OVERLOADED);
  expect(types).toContain('text_delta');
  expect(types).toContain('error');
  expect(types).not.toContain('finish');
});

it('tells a call that failed in its stream once', async () => {
  expect((await turn(START + OVERLOADED)).calls).toEqual(['error']);
});

it('says in plain words that the answer broke off when the stream just ends', async () => {
  const { types, calls, said } = await turn(START);
  expect(said).toEqual(['The connection to the AI provider broke off during the answer.']);
  expect(types).not.toContain('finish');
  expect(calls).toEqual(['error']);
});

it.each([
  [200, 'The connection to the AI provider broke off during the answer.'],
  [429, 'The AI provider answered 429: read failed'],
])(
  'a call that fails with status %s says so, with the code of a provider error',
  async (statusCode, message) => {
    const failure = new APICallError({
      message: 'read failed',
      url: 'https://llm.example.com',
      requestBodyValues: {},
      statusCode,
      isRetryable: false,
    });
    const { events } = await told(
      new MockLanguageModelV4({ doStream: () => Promise.reject(failure) })
    );
    expect(events.filter((e) => e.type === 'error')).toEqual([
      { type: 'error', message, code: 'AI_PROVIDER_ERROR' },
    ]);
  }
);

const refusedWith = (statusCode: number) =>
  new APICallError({
    message: 'invalid x-api-key',
    url: 'https://llm.example.com',
    requestBodyValues: {},
    statusCode,
    isRetryable: false,
  });
const errorOf = async (statusCode: number, provider?: { name: string; ours: boolean }) =>
  (
    await told(
      new MockLanguageModelV4({ doStream: () => Promise.reject(refusedWith(statusCode)) }),
      provider
    )
  ).events.find((e) => e.type === 'error');

it.each([401, 403])(
  'a key the provider refuses with %s has a code and names the profile',
  async (status) => {
    expect(await errorOf(status, { name: 'main', ours: false })).toEqual({
      type: 'error',
      message: `The AI provider answered ${status}: invalid x-api-key`,
      code: 'AI_PROVIDER_KEY_REFUSED',
      provider: 'main',
    });
  }
);

it('a refused key of Rediacc AI is our fault, and no word of it is about a key', async () => {
  const told = await errorOf(401, { name: 'rediacc:premium', ours: true });
  expect(told).toEqual({
    type: 'error',
    message:
      'Rediacc AI is not available at the moment. The fault is on our side, and nothing has to be changed here.',
    code: 'AI_CREDITS_ai-unavailable',
  });
});

it('control: another refusal of the provider keeps its code and names nobody', async () => {
  expect(await errorOf(429, { name: 'main', ours: false })).toEqual({
    type: 'error',
    message: 'The AI provider answered 429: invalid x-api-key',
    code: 'AI_PROVIDER_ERROR',
  });
});

it('says that no answer came when the stream ends before the first word, and not that one broke off', async () => {
  const begun = START.slice(0, START.indexOf('event: content_block_delta'));
  for (const body of [begun, '']) {
    const { types, calls, said } = await turn(body);
    expect(said).toEqual(['The AI provider ended its answer before the first word.']);
    expect(types).not.toContain('finish');
    expect(calls).toEqual(['error']);
  }
});

it('control: a whole answer finishes, and its call is told once as a success', async () => {
  const { types, calls } = await turn(START + END);
  expect(types.at(-1)).toBe('finish');
  expect(types).not.toContain('error');
  expect(calls).toEqual(['ok']);
});
