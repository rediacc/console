/**
 * A thinking block is signed over every message before it (bench-eu 2026-11-30: "Invalid
 * `signature` in `thinking` block ... Content before this block differs from when it was created,
 * first at `messages.2.content.0`"). The turn that forked mail and then listed the repositories
 * cleared the fork's result on its third step, under the list step's signed block. Within a turn,
 * every message a step already sent is sent byte-identical on every later step; across turns, an
 * altered result drops the thinking blocks signed after it.
 */

import { jsonSchema, type ModelMessage, simulateReadableStream, tool } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { clearConsumedToolResults } from '../context-trim.js';
import { runAiTurn } from '../loop.js';

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV4['doStream']>>['stream'] extends ReadableStream<infer P>
    ? P
    : never;

const USAGE = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

function step(parts: StreamPart[]) {
  return {
    stream: simulateReadableStream({
      chunks: [{ type: 'stream-start', warnings: [] } as StreamPart, ...parts],
    }),
  };
}

function thinking(id: string, signed: boolean): StreamPart[] {
  if (!signed) return [];
  const signature = { anthropic: { signature: `sig-${id}` } };
  return [
    { type: 'reasoning-start', id },
    { type: 'reasoning-delta', id, delta: `thinking ${id}` },
    { type: 'reasoning-end', id, providerMetadata: signature },
  ];
}

function callStep(id: string, signed: boolean) {
  return step([
    ...thinking(`r-${id}`, signed),
    { type: 'tool-call', toolCallId: id, toolName: 'big', input: JSON.stringify({ id }) },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'tool-calls', raw: 'tool_use' } },
  ]);
}

function textStep(signed: boolean) {
  return step([
    ...thinking('r-final', signed),
    { type: 'text-start', id: 't' },
    { type: 'text-delta', id: 't', delta: 'Done.' },
    { type: 'text-end', id: 't' },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'stop', raw: 'end_turn' } },
  ]);
}

/** A tool whose result is large enough to be cleared: a fork's whole output. */
const BIG = {
  big: tool({
    description: 'A command with a large output.',
    inputSchema: jsonSchema<{ id: string }>({
      type: 'object',
      properties: { id: { type: 'string' } },
    }),
    execute: ({ id }) =>
      Promise.resolve({
        status: 'ok',
        exitCode: 0,
        rows: 19,
        output: 'x'.repeat(2000),
        handle: id,
      }),
  }),
};

async function promptsOf(signed: boolean | readonly boolean[]): Promise<unknown[][]> {
  // One flag per step (each tool call, then the closing text); a single flag covers c1, c2, text.
  const flags = typeof signed === 'boolean' ? [signed, signed, signed] : signed;
  const calls = flags.slice(0, -1).map((s, i) => callStep(`c${i + 1}`, s));
  const mock = new MockLanguageModelV4({
    doStream: [...calls, textStep(flags.at(-1) ?? false)],
  });
  const errors: string[] = [];
  await runAiTurn({
    model: mock,
    tools: BIG,
    messages: [{ role: 'user', content: 'Fork mail on hostinger with the tag anim2' }],
    emit: (event) => {
      if (event.type === 'error') errors.push(event.message);
    },
    issueApproval: () => 'tok',
  });
  expect(errors).toEqual([]);
  return mock.doStreamCalls.map((call) => call.prompt as unknown[]);
}

describe('signed thinking blocks within a turn', () => {
  it('sends every message an earlier step sent unchanged on each later step', async () => {
    const prompts = await promptsOf(true);
    expect(prompts).toHaveLength(3);
    for (let i = 1; i < prompts.length; i++) {
      const before = prompts[i - 1];
      expect(prompts[i].slice(0, before.length)).toEqual(before);
    }
    // The third request carries both signed blocks and the first result whole.
    const third = JSON.stringify(prompts[2]);
    expect(third).toContain('sig-r-c1');
    expect(third).toContain('sig-r-c2');
    expect(third).not.toContain('[result of big');
  });

  it('keeps a result cleared at an unsigned step cleared once a later step signs a block', async () => {
    // c1 and c2 come with no thinking, so the third request clears c1's result; c3 thinks and is
    // signed over that request, so every later request must still carry c1's result cleared.
    const prompts = await promptsOf([false, false, true, true]);
    expect(prompts).toHaveLength(4);
    expect(JSON.stringify(prompts[2])).toContain('[result of big');
    for (let i = 3; i < prompts.length; i++) {
      const before = prompts[i - 1];
      expect(prompts[i].slice(0, before.length)).toEqual(before);
    }
  });

  it('still clears a consumed result when no signed block follows it', async () => {
    const prompts = await promptsOf(false);
    expect(JSON.stringify(prompts[2])).toContain('[result of big: ok, exit 0, 19 rows');
  });
});

describe('signed thinking blocks across turns', () => {
  const bigResult = (id: string): ModelMessage => ({
    role: 'tool',
    content: [
      {
        type: 'tool-result',
        toolCallId: id,
        toolName: 'big',
        output: {
          type: 'json',
          value: { status: 'ok', rows: 19, output: 'x'.repeat(2000), handle: id },
        },
      },
    ],
  });
  const signedCall = (id: string): ModelMessage => ({
    role: 'assistant',
    content: [
      {
        type: 'reasoning',
        text: `thinking ${id}`,
        providerOptions: { anthropic: { signature: `sig-${id}` } },
      },
      { type: 'tool-call', toolCallId: id, toolName: 'big', input: { id } },
    ],
  });
  const signedText = (text: string): ModelMessage => ({
    role: 'assistant',
    content: [
      {
        type: 'reasoning',
        text: 'thinking',
        providerOptions: { anthropic: { signature: 'sig-t' } },
      },
      { type: 'text', text },
    ],
  });
  const history: ModelMessage[] = [
    { role: 'user', content: 'fork mail' },
    signedCall('a'),
    bigResult('a'),
    signedCall('b'),
    bigResult('b'),
    signedText('Forked.'),
    { role: 'user', content: 'and now?' },
  ];

  it('drops the thinking blocks of earlier-turn assistant messages after an altered result', () => {
    const sent = clearConsumedToolResults(history);
    expect(JSON.stringify(sent[2])).toContain('[result of big');
    // The first call's block was signed before any alteration and stays.
    expect(sent[1]).toEqual(history[1]);
    for (const message of sent.slice(3, 6)) {
      expect(message.role === 'assistant' || message.role === 'tool').toBe(true);
      expect(JSON.stringify(message)).not.toMatch(/"reasoning"|signature/);
    }
    expect(sent[3].content).toEqual([
      { type: 'tool-call', toolCallId: 'b', toolName: 'big', input: { id: 'b' } },
    ]);
    expect(sent[5].content).toEqual([{ type: 'text', text: 'Forked.' }]);
  });

  it('sends the same earlier turns on every step of the next turn', () => {
    const first = clearConsumedToolResults(history);
    const later = clearConsumedToolResults([...history, signedCall('c'), bigResult('c')]);
    expect(later.slice(0, first.length)).toEqual(first);
    // The new turn's own result is the newest, so it stays whole.
    expect(JSON.stringify(later.at(-1))).not.toContain('[result of big');
  });

  it('keeps a result cleared at one step cleared after a later step signs a block over the stub', () => {
    const unsignedCall = (id: string): ModelMessage => ({
      role: 'assistant',
      content: [{ type: 'tool-call', toolCallId: id, toolName: 'big', input: { id } }],
    });
    const turn: ModelMessage[] = [
      { role: 'user', content: 'fork mail' },
      unsignedCall('a'),
      bigResult('a'),
      unsignedCall('b'),
      bigResult('b'),
    ];
    const cleared = new Set<number>();
    const stepN = clearConsumedToolResults(turn, cleared);
    expect(JSON.stringify(stepN[2])).toContain('[result of big');
    // The next step's model thinks: its block is signed over the request above, stub included.
    const stepN1 = clearConsumedToolResults([...turn, signedCall('c'), bigResult('c')], cleared);
    expect(stepN1.slice(0, 3)).toEqual(stepN.slice(0, 3));
    // Control: without the turn's memory the result would come back whole and alter the prefix.
    const forgetful = clearConsumedToolResults([...turn, signedCall('c'), bigResult('c')]);
    expect(JSON.stringify(forgetful[2])).not.toContain('[result of big');
  });

  it('keeps an earlier turn whole when nothing in it was cleared', () => {
    const small: ModelMessage[] = [
      { role: 'user', content: 'hi' },
      signedText('Hello.'),
      { role: 'user', content: 'again' },
    ];
    expect(clearConsumedToolResults(small)).toEqual(small);
  });
});
