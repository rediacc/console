/**
 * runAiTurn's own wiring: the effort it hands to streamText, the system prompt it sends and the
 * model call it counts for a turn that throws before any step.
 */

import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { runAiTurn } from '../loop.js';
import type { AiModelCall } from '../usage.js';

const USAGE = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

const stopStep = () => ({
  stream: simulateReadableStream({
    chunks: [
      { type: 'stream-start', warnings: [] },
      { type: 'finish', usage: USAGE, finishReason: { unified: 'stop', raw: 'end_turn' } },
    ] as never[],
  }),
});

function run(model: MockLanguageModelV4, extra: Partial<Parameters<typeof runAiTurn>[0]> = {}) {
  const events: { type: string }[] = [];
  const calls: AiModelCall[] = [];
  const done = runAiTurn({
    model,
    tools: {},
    messages: [{ role: 'user', content: 'hi' }],
    emit: (event) => events.push(event),
    issueApproval: () => 'token',
    onModelCall: (call) => calls.push(call),
    ...extra,
  });
  return { done, events, calls };
}

describe('runAiTurn effort', () => {
  it('hands the turn effort to the provider as the SDK namespace option', async () => {
    const model = new MockLanguageModelV4({ provider: 'anthropic.messages', doStream: stopStep() });
    await run(model, { effort: 'low' }).done;
    expect(model.doStreamCalls[0]?.providerOptions).toEqual({ anthropic: { effort: 'low' } });
  });

  it('control: no effort sends no provider options', async () => {
    const model = new MockLanguageModelV4({ provider: 'anthropic.messages', doStream: stopStep() });
    await run(model).done;
    expect(model.doStreamCalls[0]?.providerOptions).toBeUndefined();
  });
});

describe('runAiTurn system prompt', () => {
  it('tells the model to run read-only commands without asking first', async () => {
    const model = new MockLanguageModelV4({ doStream: stopStep() });
    await run(model).done;
    const system = model.doStreamCalls[0]?.prompt.find((m) => m.role === 'system');
    expect(JSON.stringify(system)).toContain('Run read-only commands without asking first.');
  });
});

describe('runAiTurn failures before any step', () => {
  it('counts one error call and emits one error event when the turn throws mid-stream', async () => {
    const model = new MockLanguageModelV4({
      doStream: {
        stream: simulateReadableStream({
          chunks: [
            { type: 'stream-start', warnings: [] },
            { type: 'text-start', id: 'a' },
            { type: 'text-delta', id: 'a', delta: 'hello' },
            { type: 'finish', usage: USAGE, finishReason: { unified: 'stop', raw: 'end_turn' } },
          ] as never[],
        }),
      },
    });
    const events: { type: string }[] = [];
    const calls: AiModelCall[] = [];
    let thrown = false;
    await runAiTurn({
      model,
      tools: {},
      messages: [{ role: 'user', content: 'hi' }],
      emit: (event) => {
        // The first text delta fails: an exception out of the stream loop, not a stream error part.
        if (event.type === 'text_delta' && !thrown) {
          thrown = true;
          throw new Error('page write failed');
        }
        events.push(event);
      },
      issueApproval: () => 'token',
      onModelCall: (call) => calls.push(call),
    });
    expect(events.filter((e) => e.type === 'error')).toHaveLength(1);
    expect(calls.map((c) => c.outcome)).toEqual(['error']);
  });
});
