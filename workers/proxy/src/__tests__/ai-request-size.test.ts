/** What the ledger holds credits for: the whole call, but a deferred tool only where a message names it. */
import { describe, expect, it } from 'vitest';
import { messagesRequestBytes } from '../ai-request-size';

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
const tool = (name: string, more: object = {}) => ({
  name,
  description: `${name} does something, with a text of some length ü`,
  input_schema: { type: 'object', properties: { target: { type: 'string' } } },
  ...more,
});
const LATER = { defer_loading: true };
const READ = tool('read');
const PUSH = tool('push', LATER);
const PULL = tool('pull', LATER);
const reference = (tool_name: unknown) => ({ type: 'tool_reference', tool_name });
const found = (...content: unknown[]) => ({
  role: 'user',
  content: [{ type: 'tool_result', tool_use_id: 't1', content }],
});
const ASK = { role: 'user', content: 'push it' };
const call = (tools: unknown, messages: unknown[] = [ASK], more: object = {}) => ({
  model: 'm',
  max_tokens: 10,
  messages,
  tools,
  ...more,
});
const sized = (body: Record<string, unknown>) => messagesRequestBytes(JSON.stringify(body), body);
const counted = (body: Record<string, unknown>) => sized(body).bodyBytes;
const ofTools = (body: Record<string, unknown>) => sized(body).toolBytes;

describe('the bytes of a Messages call', () => {
  it('are those of its text when no tool is deferred', () => {
    const body = call([READ]);
    const spaced = JSON.stringify(body, null, 2);
    expect(messagesRequestBytes(spaced, body).bodyBytes).toBe(
      new TextEncoder().encode(spaced).byteLength
    );
    expect(counted({ model: 'm', messages: [ASK] })).toBe(bytes({ model: 'm', messages: [ASK] }));
  });

  it('leave out a deferred tool that no message names', () => {
    expect(counted(call([READ, PUSH, PULL]))).toBe(bytes(call([READ])));
  });

  it('hold a found tool from the message on that names it, and only that one', () => {
    const history = [ASK, found(reference('push')), ASK];
    expect(counted(call([READ, PUSH, PULL], history))).toBe(
      bytes(call([READ], history)) + bytes(PUSH)
    );
  });

  it('hold a tool once for each reference to it, as the provider counts it', () => {
    const history = [ASK, found(reference('push')), found(reference('push'), reference('push'))];
    expect(counted(call([READ, PUSH], history))).toBe(
      bytes(call([READ], history)) + 3 * bytes(PUSH)
    );
  });

  it('hold a loaded tool again when a message names it', () => {
    const history = [ASK, found(reference('read'))];
    expect(counted(call([READ, PUSH], history))).toBe(bytes(call([READ], history)) + bytes(READ));
    expect(counted(call([READ], history))).toBe(bytes(call([READ], history)) + bytes(READ));
  });

  it('hold a deferred tool that the call must use', () => {
    const must = { tool_choice: { type: 'tool', name: 'push' } };
    expect(counted(call([READ, PUSH], [ASK], must))).toBe(
      bytes(call([READ], [ASK], must)) + bytes(PUSH)
    );
  });

  it.each([false, 'true', 1, null, {}])('count a tool whose marker is %j in full', (marker) => {
    const body = call([READ, tool('push', { defer_loading: marker })]);
    expect(counted(body)).toBe(bytes(body));
  });

  it.each(['gone', undefined, 7, ['push']])(
    'count every tool in full when a reference names %j, which is no tool of the call',
    (name) => {
      const body = call([READ, PUSH, PULL], [ASK, found(reference(name))]);
      expect(counted(body)).toBe(bytes(body));
    }
  );

  it('name those of the tools the provider reads', () => {
    expect(ofTools(call([READ, PUSH, PULL]))).toBe(bytes([READ]));
    expect(ofTools(call([READ, PUSH], [ASK, found(reference('push'))]))).toBe(
      bytes([READ]) + bytes(PUSH)
    );
    expect(ofTools(call([READ, PUSH], [ASK, found(reference('gone'))]))).toBe(bytes([READ, PUSH]));
    expect(ofTools(call([]))).toBeUndefined();
    expect(ofTools({ model: 'm', messages: [ASK] })).toBeUndefined();
  });

  it('are read to any depth', () => {
    let deep: unknown = reference('push');
    for (let i = 0; i < 2_000; i++) deep = [deep];
    const history = [ASK, found(deep)];
    expect(counted(call([READ, PUSH], history))).toBe(bytes(call([READ], history)) + bytes(PUSH));
  });
});
