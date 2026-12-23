/**
 * A turn that goes in circles ends in words (operator ruling of 2026-12-23): after the same call was
 * refused twice, or made three times with any answer, the next step may call no tool. The baseline of
 * 2026-12-22 made one refused restore 12 times, a refused read 12 times and one job_wait 11 times.
 */
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { jsonSchema, simulateReadableStream, type ToolSet, tool } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { MAX_TOOL_STEPS, runAiTurn } from '../loop.js';

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV4['doStream']>>['stream'] extends ReadableStream<infer P>
    ? P
    : never;
type Call = { name: string; input: unknown };

const USAGE = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

/** A turn whose model makes the calls of `next` for as long as it may, and speaks once it may not. */
async function turn(next: (step: number) => Call, answer: unknown, obeys = true) {
  let ran = 0;
  const tools: ToolSet = Object.fromEntries(
    ['restore', 'job_wait', 'read'].map((name) => [
      name,
      tool({
        inputSchema: jsonSchema<object>({ type: 'object' }),
        execute: () => {
          ran += 1;
          return Promise.resolve(answer);
        },
      }),
    ])
  );
  const model = new MockLanguageModelV4({
    doStream: (options) => {
      const speaks = obeys && options.toolChoice?.type === 'none';
      const { name, input } = next(model.doStreamCalls.length);
      const parts = speaks
        ? [
            { type: 'text-start', id: 't' },
            { type: 'text-delta', id: 't', delta: 'It keeps failing because of X.' },
            { type: 'text-end', id: 't' },
          ]
        : [
            {
              type: 'tool-call',
              toolCallId: `c${model.doStreamCalls.length}`,
              toolName: name,
              input: JSON.stringify(input),
            },
          ];
      const unified = speaks ? 'stop' : 'tool-calls';
      const finish = { type: 'finish', usage: USAGE, finishReason: { unified, raw: unified } };
      return Promise.resolve({
        stream: simulateReadableStream({
          chunks: [{ type: 'stream-start', warnings: [] }, ...parts, finish] as StreamPart[],
        }),
      });
    },
  });
  const events: AiEvent[] = [];
  await runAiTurn({
    model,
    tools,
    messages: [{ role: 'user', content: 'restore it' }],
    emit: (event) => events.push(event),
    issueApproval: () => 'tok',
  });
  const text = events.flatMap((e) => (e.type === 'text_delta' ? [e.text] : [])).join('');
  return { ran, text, requests: model.doStreamCalls };
}

const REFUSED = { status: 'refused', code: 'AI_REPEAT_REPLAYED', reason: 'already ran' };
const same =
  (name: string): (() => Call) =>
  () => ({ name, input: { a: 1 } });

describe('a turn that repeats itself', () => {
  it('speaks after the same call was refused twice', async () => {
    const { ran, text, requests } = await turn(same('restore'), REFUSED);
    expect(ran).toBe(2);
    expect(text).toBe('It keeps failing because of X.');
    // The tools stay in the request, so the cached prefix still hits.
    expect(requests.at(-1)?.tools).toEqual(requests[0]?.tools);
  });

  it('reports a job that is still running after waiting three times', async () => {
    const { ran, text } = await turn(same('job_wait'), {
      status: 'ok',
      exitCode: 0,
      output: 'running',
    });
    expect(ran).toBe(3);
    expect(text).not.toBe('');
  });

  it('counts the input whatever the order of its keys', async () => {
    const swapped = (step: number): Call => ({
      name: 'read',
      input: step % 2 === 0 ? { a: 1, b: 2 } : { b: 2, a: 1 },
    });
    expect((await turn(swapped, REFUSED)).ran).toBe(2);
  });

  it('ends even when the model calls the tool again regardless', async () => {
    const { ran } = await turn(same('restore'), REFUSED, false);
    expect(ran).toBeLessThanOrEqual(3);
  });

  it('control: different calls go on to the step limit', async () => {
    const other = (step: number): Call => ({ name: 'read', input: { page: step } });
    expect((await turn(other, { status: 'ok', exitCode: 0, output: 'x' })).ran).toBe(
      MAX_TOOL_STEPS
    );
    expect((await turn(other, REFUSED)).ran).toBe(MAX_TOOL_STEPS);
  });
});
