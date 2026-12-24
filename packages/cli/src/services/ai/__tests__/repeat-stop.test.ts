/**
 * A turn that goes in circles ends in words (operator ruling of 2026-12-23): after the same call was
 * refused twice the next step may call no tool. A call made three times with an answer gets a hint
 * first, since the work may be going well (scenario W7). The baseline of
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
async function turn(
  next: (step: number) => Call,
  answer: unknown,
  { obeys = true, words = 'It keeps failing because of X.' } = {}
) {
  let ran = 0;
  const tools: ToolSet = Object.fromEntries(
    ['restore', 'job_wait', 'read', 'search'].map((name) => [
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
            { type: 'text-delta', id: 't', delta: words },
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
  return { ran, text, events, requests: model.doStreamCalls };
}

const REFUSED = { status: 'refused', code: 'AI_REPEAT_REPLAYED', reason: 'already ran' };
const NOTE = 'Note from the executor';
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

  it('hints after three reads of a running job, and has it reported after four', async () => {
    const running = { status: 'ok', exitCode: 0, output: 'running' };
    const { ran, text, requests } = await turn(same('job_wait'), running);
    expect(ran).toBe(4);
    expect(text).toBe('It keeps failing because of X.');
    // The hint comes with the tools still allowed; the order to speak follows it.
    const notes = requests.map((r) => JSON.stringify(r.prompt).split(NOTE).length - 1);
    expect(notes).toEqual([0, 0, 0, 1, 2]);
    expect(requests[3]?.toolChoice).toEqual({ type: 'auto' });
  });

  it('gives the hint once, and lets a turn that moves on go on', async () => {
    const onward = (step: number): Call => ({ name: 'read', input: { page: Math.max(3, step) } });
    const { ran, requests } = await turn(onward, { status: 'ok', exitCode: 0, output: 'x' });
    expect(ran).toBe(MAX_TOOL_STEPS - 1);
    expect(JSON.stringify(requests.at(-2)?.prompt).split(NOTE)).toHaveLength(2);
  });

  it.each([
    ['a raw tool call', '<|tool_call>call:restore{a:1}<tool_call|>'],
    ['nothing', ''],
  ])('says itself why it stopped when the model writes %s', async (_what, words) => {
    const { text } = await turn(same('restore'), REFUSED, { words });
    expect(text).toBe('Stopped: the same command was refused twice.');
  });

  it('names the command the last search found, for a person to run', async () => {
    const line = 'rdc backup strategy set <strategy> [--cron <expression>]';
    const answerOf = (commands: object[], note?: string) => ({
      status: 'ok',
      exitCode: 0,
      output: `BEGIN x\n${JSON.stringify({ commands, ...(note ? { note } : {}) })}\nEND x`,
    });
    const same4 = (hit: object, note?: string) =>
      turn(same('search'), answerOf([hit], note), { words: '' });
    const { text } = await same4({ does: 'Sets it.', how: 'handoff', line });
    expect(text).toContain('Stopped:');
    expect(text).toContain(`\`${line}\``);
    // Nothing that deletes or cannot be undone is advice for a turn that did not find its way (W9).
    for (const risky of [
      'rdc backup strategy remove <strategy>',
      'rdc repo delete <ref>',
      'rdc nonsense',
    ]) {
      expect((await same4({ how: 'handoff', line: risky })).text).not.toContain('rdc');
    }
    // A tool of the chat is not for the person to run, and a weak match is no advice.
    expect(
      (await same4({ cmd: 'rdc repo up <ref>', how: 'run', tool: 'repo_up' })).text
    ).not.toContain('rdc');
    expect((await same4({ how: 'handoff', line }, 'Weak match: check it.')).text).not.toContain(
      'rdc'
    );
  });

  it('keeps the words around a raw tool call', async () => {
    const words = 'The backup is locked. <|tool_call>call:restore{a:1}<tool_call|>';
    expect((await turn(same('restore'), REFUSED, { words })).text).toBe('The backup is locked.');
  });

  it('counts the input whatever the order of its keys', async () => {
    const swapped = (step: number): Call => ({
      name: 'read',
      input: step % 2 === 0 ? { a: 1, b: 2 } : { b: 2, a: 1 },
    });
    expect((await turn(swapped, REFUSED)).ran).toBe(2);
  });

  it('ends even when the model calls the tool again regardless', async () => {
    const { ran, text, events } = await turn(same('restore'), REFUSED, { obeys: false });
    expect(ran).toBe(2);
    expect(text).toBe('Stopped: the same command was refused twice.');
    expect(events.map((e) => e.type)).not.toContain('error');
    expect(events.at(-1)).toEqual({ type: 'finish', reason: 'stop' });
  });

  it('keeps the last step of a turn for the answer', async () => {
    const other = (step: number): Call => ({ name: 'read', input: { page: step } });
    for (const answer of [{ status: 'ok', exitCode: 0, output: 'x' }, REFUSED]) {
      const { ran, text, requests } = await turn(other, answer);
      expect(ran).toBe(MAX_TOOL_STEPS - 1);
      expect(text).toBe('It keeps failing because of X.');
      expect(requests).toHaveLength(MAX_TOOL_STEPS);
      expect(JSON.stringify(requests.at(-1)?.prompt)).toContain('last step');
    }
    const silent = await turn(other, REFUSED, { words: '' });
    expect(silent.text).toBe('Stopped: this turn used all its steps before it had an answer.');
  });
});

describe('a reply cut off at its length limit', () => {
  const CUT =
    'The answer was cut off at its length limit before it began. Ask again, or ask for one step at a time.';

  /** A turn whose replies are `written` in order, each `length` one cut off after its words. */
  async function cutTurn(
    written: { text?: string; call?: string; reason: 'length' | 'stop' | 'fail' | 'tool-calls' }[]
  ) {
    const model = new MockLanguageModelV4({
      doStream: () => {
        const {
          text = '',
          call,
          reason,
        } = written[model.doStreamCalls.length - 1] ?? { reason: 'stop' };
        if (reason === 'fail') return Promise.reject(new Error('rate limited'));
        const words = [
          { type: 'text-start', id: 't' },
          { type: 'text-delta', id: 't', delta: text },
          { type: 'text-end', id: 't' },
        ];
        return Promise.resolve({
          stream: simulateReadableStream({
            chunks: [
              { type: 'stream-start', warnings: [] },
              ...(text ? words : []),
              ...(call
                ? [{ type: 'tool-call', toolCallId: 'c1', toolName: call, input: '{}' }]
                : []),
              { type: 'finish', usage: USAGE, finishReason: { unified: reason, raw: reason } },
            ] as StreamPart[],
          }),
        });
      },
    });
    const events: AiEvent[] = [];
    await runAiTurn({
      model,
      tools: {
        read: tool({ inputSchema: jsonSchema<object>({ type: 'object' }), execute: () => 'x' }),
      },
      messages: [{ role: 'user', content: 'restore it' }],
      emit: (event) => events.push(event),
      issueApproval: () => 'tok',
    });
    const said = events.flatMap((e) => (e.type === 'text_delta' ? [e.text] : [])).join('');
    return { said: said.trim(), events, requests: model.doStreamCalls };
  }

  it('before its first word may go on once with its tools, and is told not to think it through again', async () => {
    // Without tools the model wrote the call it was about to make as text, and the user read that the
    // answer was cut off (q023, q094, q111).
    const { said, events, requests } = await cutTurn([
      { reason: 'length' },
      { call: 'read', reason: 'tool-calls' },
      { text: 'Done.', reason: 'stop' },
    ]);
    expect(said).toBe('Done.');
    expect(requests).toHaveLength(3);
    expect(requests[1]?.toolChoice).toEqual({ type: 'auto' });
    expect(JSON.stringify(requests[1]?.prompt.at(-1))).toContain('Do not think it through again');
    expect(events.filter((e) => e.type === 'tool_result')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'finish')).toEqual([{ type: 'finish', reason: 'stop' }]);
  });

  it('cut off again gets one short try to answer, without tools', async () => {
    const { said, events, requests } = await cutTurn([
      { reason: 'length' },
      { reason: 'length' },
      { text: 'Run rdc backup undelete.', reason: 'stop' },
    ]);
    expect(said).toBe('Run rdc backup undelete.');
    expect(requests).toHaveLength(3);
    expect(requests[2]?.toolChoice).toEqual({ type: 'none' });
    expect(requests[2]?.maxOutputTokens).toBeLessThan(requests[0]?.maxOutputTokens ?? 0);
    expect(JSON.stringify(requests[2]?.prompt)).toContain('restore it');
    // Every call is paid for, and the page sees one end.
    expect(events.filter((e) => e.type === 'usage')).toHaveLength(3);
    expect(events.filter((e) => e.type === 'finish')).toEqual([{ type: 'finish', reason: 'stop' }]);
  });

  it('ends like any cut-off reply when the provider refuses to go on, and does not call it again', async () => {
    const { said, events, requests } = await cutTurn([{ reason: 'length' }, { reason: 'fail' }]);
    expect(requests).toHaveLength(2);
    expect(said).toBe(CUT);
    expect(events.map((e) => e.type)).not.toContain('error');
    expect(events.at(-1)).toEqual({ type: 'finish', reason: 'length' });
  });

  it('says so when the short try has no words either, and does not try again', async () => {
    const { said, requests } = await cutTurn([
      { reason: 'length' },
      { reason: 'length' },
      { reason: 'length' },
    ]);
    expect(said).toBe(CUT);
    expect(requests).toHaveLength(3);
  });

  it('ends like any cut-off reply when the short try itself fails, with no error of its own', async () => {
    const { said, events, requests } = await cutTurn([
      { reason: 'length' },
      { reason: 'length' },
      { reason: 'fail' },
    ]);
    expect(requests).toHaveLength(3);
    expect(said).toBe(CUT);
    expect(events.map((e) => e.type)).not.toContain('error');
    expect(events.filter((e) => e.type === 'finish')).toEqual([
      { type: 'finish', reason: 'length' },
    ]);
  });

  it('control: a reply cut off in the middle keeps its words and is not asked again', async () => {
    const { said, requests } = await cutTurn([{ text: 'The backup is', reason: 'length' }]);
    expect(said).toBe('The backup is');
    expect(requests).toHaveLength(1);
  });
});
