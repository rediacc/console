/**
 * The hidden thinking of a Claude model goes back to the provider unchanged with the next step of the turn: the provider
 * signed over it, and without it the model has lost its own thought. The loop takes it from the SDK's collected messages.
 */
import { createAnthropic } from '@ai-sdk/anthropic';
import { jsonSchema, tool } from 'ai';
import { expect, it } from 'vitest';
import { runAiTurn } from '../loop.js';

interface Block {
  type: string;
  data?: string;
  signature?: string;
}

const HIDDEN = { type: 'redacted_thinking', data: 'opaque-data' };
const USAGE = { input_tokens: 1, output_tokens: 1 };

/** What the second request of a turn sends back of the first answer, which thinks, then calls a tool. */
async function sentBack(thought: object, deltas: object[]): Promise<Block[]> {
  const bodies: { messages: { role: string; content: Block[] }[] }[] = [];
  const answer = (blocks: { start: object; deltas: object[] }[], reason: string) => {
    const message = { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [] };
    const events = [
      { type: 'message_start', message: { ...message, usage: USAGE } },
      ...blocks.flatMap(({ start, deltas: parts }, index) => [
        { type: 'content_block_start', index, content_block: start },
        ...parts.map((delta) => ({ type: 'content_block_delta', index, delta })),
        { type: 'content_block_stop', index },
      ]),
      {
        type: 'message_delta',
        delta: { stop_reason: reason, stop_sequence: null },
        usage: USAGE,
      },
      { type: 'message_stop' },
    ];
    const text = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
    return new Response(text, { headers: { 'content-type': 'text/event-stream' } });
  };
  const call = {
    start: { type: 'tool_use', id: 'c1', name: 'look', input: {} },
    deltas: [{ type: 'input_json_delta', partial_json: '{}' }],
  };
  const words = {
    start: { type: 'text', text: '' },
    deltas: [{ type: 'text_delta', text: 'done' }],
  };
  const model = createAnthropic({
    apiKey: 'k',
    fetch: (_url, init) => {
      bodies.push(JSON.parse(init?.body as string) as (typeof bodies)[number]);
      return Promise.resolve(
        bodies.length === 1
          ? answer([{ start: thought, deltas }, call], 'tool_use')
          : answer([words], 'end_turn')
      );
    },
  })('claude-sonnet-5-6');
  await runAiTurn({
    model,
    tools: {
      look: tool({
        inputSchema: jsonSchema<object>({ type: 'object', properties: {} }),
        execute: () => Promise.resolve({ status: 'ok' }),
      }),
    },
    messages: [{ role: 'user', content: 'go' }],
    emit: () => undefined,
    issueApproval: () => 'tok',
  });
  expect(bodies).toHaveLength(2);
  return bodies[1].messages.find(({ role }) => role === 'assistant')?.content ?? [];
}

it('a redacted block goes back as it came', async () => {
  expect((await sentBack(HIDDEN, []))[0]).toMatchObject(HIDDEN);
});

it('a signed block keeps its signature', async () => {
  const [block] = await sentBack({ type: 'thinking', thinking: '', signature: '' }, [
    { type: 'thinking_delta', thinking: '', estimated_tokens: 50 },
    { type: 'signature_delta', signature: 'signed' },
  ]);
  expect(block).toMatchObject({ type: 'thinking', signature: 'signed' });
});

// The SDK puts the estimate in the place of the block's data. While it does, the provider must not be asked for such
// estimates (beta `thinking-token-count`). Red here means that it was repaired.
it('a redacted block with an estimate of its tokens is lost', async () => {
  const blocks = await sentBack(HIDDEN, [
    { type: 'thinking_delta', thinking: '', estimated_tokens: 50 },
  ]);
  expect(blocks.map(({ type }) => type)).toEqual(['tool_use']);
});
