/**
 * runAiTurn's own wiring: the effort and prompt caching it hands to streamText, the system prompt
 * and tool catalog it sends (byte-identical from turn to turn), and the model call it counts for a
 * turn that throws before any step.
 */

import { jsonSchema, simulateReadableStream, type ToolSet, tool } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { byCodeUnit, runAiTurn } from '../loop.js';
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
  it('hands the turn effort to the provider as the SDK namespace option, beside the history marker', async () => {
    const model = new MockLanguageModelV4({ provider: 'anthropic.messages', doStream: stopStep() });
    await run(model, { effort: 'low' }).done;
    expect(model.doStreamCalls[0]?.providerOptions).toEqual({
      anthropic: { effort: 'low', cacheControl: { type: 'ephemeral' } },
    });
  });

  it('control: no effort on an OpenAI-compatible model sends no provider options', async () => {
    const model = new MockLanguageModelV4({ provider: 'mistral.chat', doStream: stopStep() });
    await run(model, { cacheKey: 'k1' }).done;
    expect(model.doStreamCalls[0]?.providerOptions).toBeUndefined();
  });

  it('sends the OpenAI preset a prompt_cache_key beside its effort', async () => {
    const model = new MockLanguageModelV4({ provider: 'openai.chat', doStream: stopStep() });
    await run(model, { effort: 'high', cacheKey: 'k1' }).done;
    expect(model.doStreamCalls[0]?.providerOptions).toEqual({
      openai: { reasoningEffort: 'high', prompt_cache_key: 'k1' },
    });
  });
});

const catalog = (): ToolSet => ({
  repo_list: tool({ description: 'List repos.', inputSchema: jsonSchema({ type: 'object' }) }),
  machine_list: tool({
    description: 'List machines.',
    inputSchema: jsonSchema({ type: 'object' }),
  }),
  zone_status: tool({ description: 'Zone status.', inputSchema: jsonSchema({ type: 'object' }) }),
});

/** The tools and system of one recorded call, as the SDK hands them to the provider. */
function prefixOf(model: MockLanguageModelV4, call: number) {
  const options = model.doStreamCalls[call];
  return JSON.stringify({
    tools: options?.tools,
    system: options?.prompt.filter((m) => m.role === 'system'),
  });
}

describe('runAiTurn prompt cache prefix', () => {
  it('sends byte-identical tools and system on two turns of one conversation, the ledger in neither', async () => {
    const model = new MockLanguageModelV4({
      provider: 'anthropic.messages',
      doStream: async () => stopStep(),
    });
    const ledger = 'Tool results stored: r1 repo_list';
    await run(model, { tools: catalog(), context: ledger }).done;
    await run(model, {
      tools: catalog(),
      context: `${ledger}\nr2 machine_list`,
      messages: [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: 'hello' },
        { role: 'user', content: 'and machines?' },
      ],
    }).done;
    expect(model.doStreamCalls).toHaveLength(2);
    expect(prefixOf(model, 0)).toBe(prefixOf(model, 1));
    expect(prefixOf(model, 1)).not.toContain('Tool results stored');
    // The ledger rides the last user message instead.
    const last = model.doStreamCalls[1]?.prompt.at(-1);
    expect(last?.role).toBe('user');
    expect(JSON.stringify(last)).toContain('r2 machine_list');
    expect(JSON.stringify(model.doStreamCalls[1]?.prompt.slice(0, -1))).not.toContain(
      'r2 machine_list'
    );
  });

  it('sends the tools sorted by name, the last one and the system prompt marked for an hour', async () => {
    const model = new MockLanguageModelV4({ provider: 'anthropic.messages', doStream: stopStep() });
    await run(model, { tools: catalog() }).done;
    const call = model.doStreamCalls[0];
    const names = (call?.tools ?? []).map((t) => t.name);
    expect(names).toEqual([...names].sort(byCodeUnit));
    const marked = (call?.tools ?? []).filter((t) => 'providerOptions' in t && t.providerOptions);
    expect(marked.map((t) => t.name)).toEqual([names.at(-1)]);
    expect(
      marked[0] && 'providerOptions' in marked[0] ? marked[0].providerOptions : undefined
    ).toEqual({
      anthropic: { cacheControl: { type: 'ephemeral', ttl: '1h' } },
    });
    const system = call?.prompt.find((m) => m.role === 'system');
    expect(system?.providerOptions).toEqual({
      anthropic: { cacheControl: { type: 'ephemeral', ttl: '1h' } },
    });
  });

  it('control: an OpenAI-compatible model gets no cache marker on a tool or the system prompt', async () => {
    const model = new MockLanguageModelV4({ provider: 'openai.chat', doStream: stopStep() });
    await run(model, { tools: catalog() }).done;
    const call = model.doStreamCalls[0];
    expect(JSON.stringify(call?.tools)).not.toContain('cacheControl');
    expect(call?.prompt.find((m) => m.role === 'system')?.providerOptions).toBeUndefined();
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
