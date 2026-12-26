/** A call holds text alone: the bytes of a picture or a document do not tell what the provider charges for it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  WorkerEntrypoint: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown
    ) {}
  },
}));

import { chat, codeOf, messages, setup, valid } from './helpers/ai-egress-harness';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const URL_SOURCE = { type: 'url', url: 'https://example.com/a' };
const DATA = { type: 'base64', media_type: 'image/png', data: 'AAAA' };
const user = (...content: unknown[]) => ({ messages: [{ role: 'user', content }] });
const whole = (content: unknown) => ({ messages: [{ role: 'user', content }] });
const result = (...content: unknown[]) => user({ type: 'tool_result', tool_use_id: 't1', content });

describe('a call with something else than text', () => {
  it.each([
    ['a picture by its address', messages(user({ type: 'image', source: URL_SOURCE }))],
    ['a picture in the call', messages(user({ type: 'image', source: DATA }))],
    ['a document by its address', messages(user({ type: 'document', source: URL_SOURCE }))],
    [
      'a document by its file id',
      messages(user({ type: 'document', source: { type: 'file', file_id: 'f' } })),
    ],
    ['a picture in the result of a tool', messages(result({ type: 'image', source: URL_SOURCE }))],
    ['a block nobody knows', messages(user({ type: 'text', text: 'a' }, { type: 'new_block' }))],
    ['a block without a type', messages(user({ source: URL_SOURCE }))],
    ['a picture as the content itself', messages(whole({ type: 'image', source: URL_SOURCE }))],
    [
      'a picture in a list within the list',
      messages(user([{ type: 'image', source: URL_SOURCE }])),
    ],
    [
      'a picture as the result of a tool itself',
      messages(user({ type: 'tool_result', tool_use_id: 't1', content: { type: 'image' } })),
    ],
    ['a picture in a list within the result of a tool', messages(result([{ type: 'image' }]))],
    [
      'the result of a tool within one',
      messages(result({ type: 'tool_result', tool_use_id: 't2', content: 'a' })),
    ],
    ['a bare word in the list', messages(user('a'))],
    ['a message that is a list', messages({ messages: [[{ type: 'image' }]] })],
    ['a system text that is a picture', messages({ system: { type: 'image', source: DATA } })],
    ['a picture as the content of the chat format', chat(valid(whole({ type: 'image_url' })))],
    ['a picture in the system text', messages({ system: [{ type: 'image', source: DATA }] })],
    [
      'a picture of the chat format',
      chat(valid(user({ type: 'image_url', image_url: { url: 'https://example.com/a' } }))),
    ],
    ['a file of the chat format', chat(valid(user({ type: 'file', file: { file_id: 'f' } })))],
  ])('is refused before anything is held: %s', async (_what, call) => {
    const { egress, calls } = setup();
    const response = await egress.fetch(call);
    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe('content-not-supported');
    expect(calls.reserves).toHaveLength(0);
    expect(calls.upstream).toHaveLength(0);
  });

  it('control: every block the chat sends passes, and so does a tool input that looks like a picture', async () => {
    const { egress, calls } = setup();
    const history = [
      { role: 'user', content: 'a' },
      {
        role: 'assistant',
        content: [
          { type: 'thinking', thinking: '', signature: 's' },
          { type: 'redacted_thinking', data: 'd' },
          { type: 'text', text: 'b' },
          { type: 'tool_use', id: 't1', name: 'read', input: { content: [{ type: 'image' }] } },
        ],
      },
      ...result({ type: 'text', text: 'c' }, { type: 'tool_reference', tool_name: 'read' })
        .messages,
      ...user({ type: 'tool_result', tool_use_id: 't2', content: 'd' }).messages,
    ];
    const system = [{ type: 'text', text: 's' }];
    expect((await egress.fetch(messages({ messages: history, system }))).status).toBe(200);
    const parts = user({ type: 'text', text: 'a' }).messages;
    const tool = { role: 'tool', tool_call_id: 't1', content: 'b' };
    const called = { role: 'assistant', content: null, tool_calls: [] };
    expect((await egress.fetch(chat(valid({ messages: [...parts, called, tool] })))).status).toBe(
      200
    );
    expect(calls.upstream).toHaveLength(2);
  });
});
