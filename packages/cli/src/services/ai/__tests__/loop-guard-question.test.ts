/**
 * The turn stops after a question card the executor itself sent for a guard-stopped call (GR4), the
 * way it stops after the model's own `ask_user`, so the model cannot keep replying beside the card.
 */

import { jsonSchema, simulateReadableStream, tool } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { runAiTurn } from '../loop.js';

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV4['doStream']>>['stream'] extends ReadableStream<infer P>
    ? P
    : never;

const USAGE = {
  inputTokens: {
    total: 1,
    noCache: 1,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

const step = (parts: StreamPart[]) => ({
  stream: simulateReadableStream({
    chunks: [{ type: 'stream-start', warnings: [] } as StreamPart, ...parts],
  }),
});

/** A model that calls `repo_up` as call c1, then answers in text when it is asked again. */
function scripted() {
  let calls = 0;
  return new MockLanguageModelV4({
    doStream: () => {
      calls += 1;
      return Promise.resolve(
        calls === 1
          ? step([
              {
                type: 'tool-call',
                toolCallId: 'c1',
                toolName: 'repo_up',
                input: '{}',
              },
              {
                type: 'finish',
                usage: USAGE,
                finishReason: { unified: 'tool-calls', raw: 'tool_use' },
              },
            ])
          : step([
              { type: 'text-start', id: 't' },
              { type: 'text-delta', id: 't', delta: 'Starting the first one.' },
              { type: 'text-end', id: 't' },
              {
                type: 'finish',
                usage: USAGE,
                finishReason: { unified: 'stop', raw: 'end_turn' },
              },
            ])
      );
    },
  });
}

const tools = () => ({
  repo_up: tool({
    description: 'Start a repo.',
    inputSchema: jsonSchema({ type: 'object' }),
    execute: async () => ({ status: 'refused', reason: 'Which repo?' }),
  }),
});

async function run(askedByExecutor?: (toolCallId: string) => boolean) {
  const model = scripted();
  await runAiTurn({
    model,
    tools: tools(),
    messages: [{ role: 'user', content: 'start the repo' }],
    emit: () => undefined,
    issueApproval: () => 'token',
    ...(askedByExecutor ? { askedByExecutor } : {}),
  });
  return model.doStreamCalls.length;
}

describe('a question card the executor sent for a stopped call', () => {
  it('ends the turn after the step, so the model makes no second call', async () => {
    expect(await run((id) => id === 'c1')).toBe(1);
  });

  it('control: a card for another call does not stop this one', async () => {
    expect(await run((id) => id === 'other')).toBe(2);
  });

  it('control: no executor card at all lets the model reply', async () => {
    expect(await run()).toBe(2);
  });
});
