/**
 * The context budget: what a request gives up when it is too long, in which order, and that it never gives up what the user
 * wrote. Seen in the calls that reach the model, with the whole tool list of the chat.
 */

import { ESSENTIAL_TOOLS } from '@rediacc/shared/mcp/essentials';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import {
  APICallError,
  jsonSchema,
  type ModelMessage,
  simulateReadableStream,
  type ToolSet,
  tool,
} from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import {
  AI_CONTEXT_FULL,
  isContextFull,
  LearnedWindows,
  outputCapOf,
  windowIn,
} from '../context-budget.js';
import { type AiTurnInput, runAiTurn } from '../loop.js';

type Call = MockLanguageModelV4['doStreamCalls'][number];
type Event = { type: string; code?: string; message?: string };

const LONG = `<<data>>\n${'row of a table with some words in it\n'.repeat(120)}<<end>>`;
const HIT = (name: string) => JSON.stringify({ commands: [{ cmd: 'x', how: 'run', tool: name }] });

/** The chat's tools as the page's turn has them, each with its real schema. */
function chatTools(output: (name: string) => string): ToolSet {
  const make = (name: string, description: string, schema: object) =>
    tool({
      description,
      inputSchema: jsonSchema<object>(schema),
      execute: () => Promise.resolve({ status: 'ok', output: output(name) }),
    });
  return Object.fromEntries([
    ['search', make('search', 'Finds commands.', { type: 'object', properties: {} })],
    ...listProxyTools().map(({ name, description, inputSchema }) => [
      name,
      make(name, description, inputSchema),
    ]),
  ]) as ToolSet;
}

const failure = (responseBody: string, message = 'Bad Request') =>
  new APICallError({
    message,
    url: 'http://x',
    requestBodyValues: {},
    statusCode: 400,
    responseBody,
  });

interface Scene {
  window?: number;
  calls?: string[];
  messages?: ModelMessage[];
  output?: (name: string) => string;
  /** What the provider counts for each call. */
  counted?: number;
  maxOutputTokens?: number;
  provider?: string;
  fails?: Error;
  /** A provider that takes at most so many characters of a request, and names its window when it refuses. */
  refusesOver?: { chars: number; body: string };
}

async function turn(scene: Scene) {
  const { calls = [], counted = 0, fails } = scene;
  let made = 0;
  const events: Event[] = [];
  const told: string[] = [];
  const windows: number[] = [];
  const model = new MockLanguageModelV4({
    provider: scene.provider ?? 'mock',
    doStream: (options) => {
      if (fails) return Promise.reject(fails);
      const { refusesOver } = scene;
      const asked = JSON.stringify([options.prompt, options.tools]).length;
      if (refusesOver && asked > refusesOver.chars)
        return Promise.reject(failure(refusesOver.body));
      const name = calls[made];
      made += 1;
      const input = { total: counted, noCache: counted, cacheRead: 0, cacheWrite: 0 };
      const usage = { inputTokens: input, outputTokens: { total: 1, text: 1, reasoning: 0 } };
      const reason = name ? ('tool-calls' as const) : ('stop' as const);
      return Promise.resolve({
        stream: simulateReadableStream({
          chunks: [
            { type: 'stream-start' as const, warnings: [] },
            ...(name
              ? [
                  {
                    type: 'tool-call' as const,
                    toolCallId: `c${made}`,
                    toolName: name,
                    input: '{}',
                  },
                ]
              : [
                  { type: 'text-start' as const, id: 't' },
                  { type: 'text-delta' as const, id: 't', delta: 'Done.' },
                  { type: 'text-end' as const, id: 't' },
                ]),
            { type: 'finish' as const, finishReason: { unified: reason, raw: reason }, usage },
          ],
        }),
      });
    },
  });
  await runAiTurn({
    model,
    tools: chatTools(scene.output ?? (() => 'ok')),
    messages: scene.messages ?? [{ role: 'user', content: 'go' }],
    emit: (event) => events.push(event as Event),
    issueApproval: () => 'tok',
    onModelCall: ({ outcome }) => told.push(outcome),
    onWindow: (window) => windows.push(window),
    ...(scene.window === undefined ? {} : { contextTokens: scene.window }),
    ...(scene.maxOutputTokens ? { maxOutputTokens: scene.maxOutputTokens } : {}),
  } satisfies AiTurnInput);
  return { sent: model.doStreamCalls, events, told, windows };
}

const namesOf = ({ tools = [] }: Call) => tools.map(({ name }) => name);
const textOf = ({ prompt }: Call) => JSON.stringify(prompt);
const errorOf = (events: Event[]) => events.find(({ type }) => type === 'error');

/** A history of `turns` questions, each answered by a call and a long reply. */
const history = (turns: number, words = 400): ModelMessage[] =>
  Array.from({ length: turns }, (_, at): ModelMessage[] => [
    { role: 'user', content: `question ${at}` },
    {
      role: 'assistant',
      content: [{ type: 'tool-call', toolCallId: `h${at}`, toolName: 'repo_list', input: {} }],
    },
    {
      role: 'tool',
      content: [
        {
          type: 'tool-result',
          toolCallId: `h${at}`,
          toolName: 'repo_list',
          output: { type: 'text', value: `[result ${at}]` },
        },
      ],
    },
    { role: 'assistant', content: `reply ${at} ${'word '.repeat(words)}` },
  ]).flat();

describe('a request that fits', () => {
  it('is not touched, and without a window nothing is', async () => {
    for (const window of [200_000, undefined]) {
      const { sent, events } = await turn({
        window,
        messages: [...history(3), { role: 'user', content: 'go' }],
      });
      expect(namesOf(sent[0])).toContain('present');
      expect(namesOf(sent[0])).toContain('repo_push');
      expect(textOf(sent[0])).toContain('reply 0');
      expect(errorOf(events)).toBeUndefined();
    }
  });
});

describe('a small window with the whole tool list', () => {
  const window = 24_000;

  it('gives up the decoration, then the command tools that nobody asked for, and keeps the essential ones', async () => {
    const { sent, events } = await turn({ window });
    const names = namesOf(sent[0]);
    for (const gone of ['plan', 'present', 'suggest', 'repo_push'])
      expect(names).not.toContain(gone);
    expect(names).toEqual(expect.arrayContaining([...ESSENTIAL_TOOLS, 'search']));
    expect(errorOf(events)).toBeUndefined();
  });

  it('a tool that a search named, or that the chat called before, is offered', async () => {
    const { sent } = await turn({
      window,
      calls: ['search'],
      output: (name) => (name === 'search' ? HIT('repo_push') : 'ok'),
    });
    expect(namesOf(sent[0])).not.toContain('repo_push');
    expect(namesOf(sent[1])).toContain('repo_push');
    const [question, call, result, reply] = history(1);
    const text = JSON.stringify([call, result]).replaceAll('repo_list', 'repo_push');
    const [called, answered] = JSON.parse(text) as ModelMessage[];
    const again = await turn({
      window,
      messages: [question, called, answered, reply, { role: 'user', content: 'again' }],
    });
    expect(namesOf(again.sent[0])).toContain('repo_push');
  });

  it('leaves out the oldest replies, one after the other, and never a word of the user', async () => {
    const first: ModelMessage = { role: 'user', content: 'Never touch prod.' };
    const messages = [
      first,
      ...history(12, 1500).slice(1),
      { role: 'user' as const, content: 'go on' },
    ];
    const { sent, events } = await turn({ window, messages });
    const text = textOf(sent[0]);
    expect(errorOf(events)).toBeUndefined();
    expect(text).toContain('Never touch prod.');
    for (let at = 1; at < 12; at += 1) expect(text).toContain(`question ${at}`);
    expect(text).not.toContain('reply 0');
    expect(text).toContain('reply 11');
    const roles = sent[0].prompt.map(({ role }) => role).filter((role) => role !== 'system');
    expect(roles.some((role, at) => role === 'user' && roles[at + 1] === 'user')).toBe(false);
  });

  it('ends with a full context when only the words of the user are left, and calls nothing', async () => {
    const messages: ModelMessage[] = [
      { role: 'user', content: `Never touch prod. ${'word '.repeat(20_000)}` },
      { role: 'assistant', content: 'Understood.' },
      { role: 'user', content: 'restart it' },
    ];
    const { sent, events, told } = await turn({ window, messages, calls: ['repo_up'] });
    expect(sent).toHaveLength(0);
    expect(errorOf(events)).toMatchObject({ code: AI_CONTEXT_FULL });
    expect(told).toEqual([]);
  });

  it('cuts the newest result to its first lines and keeps the end of its fence', async () => {
    const { sent } = await turn({
      window: 18_000,
      calls: ['repo_list'],
      output: () => LONG.repeat(10),
    });
    const text = textOf(sent[1]);
    expect(text).toContain('the rest was cut to save space');
    expect(text).toContain('<<end>>');
    expect(text.length).toBeLessThan(textOf(sent[0]).length + 3_000);
  });
});

describe('a window nobody knows', () => {
  const LLAMA = '{"error":{"code":400,"type":"exceed_context_size_error","n_ctx":24000}}';

  it('is learned from the refusal: the step is taken once more within it, and the turn goes on', async () => {
    const refusesOver = { chars: 70_000, body: LLAMA };
    const { sent, events, told, windows } = await turn({ refusesOver });
    expect(sent).toHaveLength(2);
    expect(namesOf(sent[0])).toContain('repo_push');
    expect(namesOf(sent[1])).not.toContain('repo_push');
    expect(windows).toEqual([24_000]);
    expect(told).toEqual(['error', 'ok']);
    expect(errorOf(events)).toBeUndefined();
    expect(events.filter(({ type }) => type === 'finish')).toHaveLength(1);
  });

  it('keeps the steps before a refusal in the middle of a turn: no command runs twice', async () => {
    const ran: string[] = [];
    const output = (name: string) => {
      ran.push(name);
      return LONG.repeat(12);
    };
    const free = await turn({ calls: ['repo_list'], output });
    const first = JSON.stringify([free.sent[0].prompt, free.sent[0].tools]).length;
    ran.length = 0;
    const { sent, events } = await turn({
      calls: ['repo_list'],
      output,
      refusesOver: { chars: first + 5_000, body: LLAMA },
    });
    expect(sent).toHaveLength(3);
    expect(ran).toEqual(['repo_list']);
    expect(textOf(sent[2])).toContain('the rest was cut to save space');
    expect(errorOf(events)).toBeUndefined();
  });

  it('is asked for once only: a second refusal, and one that names no window, are told', async () => {
    const twice = await turn({ refusesOver: { chars: 1, body: LLAMA } });
    expect(twice.sent).toHaveLength(2);
    expect(errorOf(twice.events)?.code).toBe(AI_CONTEXT_FULL);
    const body = '{"error":{"code":"context_length_exceeded"}}';
    const nameless = await turn({ refusesOver: { chars: 1, body } });
    expect(nameless.sent).toHaveLength(1);
    expect(errorOf(nameless.events)?.code).toBe(AI_CONTEXT_FULL);
  });

  it('a window that is known is not asked for again', async () => {
    const { sent } = await turn({ window: 200_000, refusesOver: { chars: 1, body: LLAMA } });
    expect(sent).toHaveLength(1);
  });

  it.each([
    [LLAMA, 24_000],
    ['{"error":{"message":"prompt is too long: 210000 tokens > 200000 maximum"}}', 200_000],
    [
      '{"error":{"code":"context_length_exceeded","message":"This model\'s maximum context length is 128000 tokens."}}',
      128_000,
    ],
    ['{"error":{"message":"n_ctx is wrong","n_ctx":24000}}', undefined],
  ])('reads %s', (body, window) => expect(windowIn(failure(body))).toBe(window));

  it('is kept for a conversation, the oldest forgotten first', () => {
    const windows = new LearnedWindows();
    for (let at = 0; at <= 1000; at += 1) windows.set(`c${at}`, at + 1);
    expect([windows.of('c0'), windows.of('c1'), windows.of('c1000')]).toEqual([undefined, 2, 1001]);
  });
});

it('learns from what the provider counted', async () => {
  const calls = ['repo_list'];
  const honest = await turn({ window: 60_000, calls });
  expect(namesOf(honest.sent[1])).toContain('repo_push');
  const dearer = await turn({ window: 60_000, calls, counted: 80_000 });
  expect(namesOf(dearer.sent[1])).not.toContain('repo_push');
});

it('leaves the tool list of an Anthropic model as it is', async () => {
  const { sent, events } = await turn({ window: 24_000, provider: 'anthropic.messages' });
  expect(sent).toHaveLength(0);
  expect(errorOf(events)?.code).toBe(AI_CONTEXT_FULL);
});

describe('a provider that says the request is too long', () => {
  it.each([
    ['llama.cpp', failure('{"error":{"code":400,"type":"exceed_context_size_error"}}')],
    [
      'Anthropic',
      failure('{"error":{"message":"prompt is too long: 210000 tokens > 200000 maximum"}}'),
    ],
    ['OpenAI', failure('{"error":{"code":"context_length_exceeded"}}')],
  ])('%s: is told as a full context', async (_name, fails) => {
    const { events, told } = await turn({ fails, window: 200_000 });
    expect(errorOf(events)).toMatchObject({ code: AI_CONTEXT_FULL });
    expect(told).toEqual(['error']);
  });

  it('control: any other refusal stays the provider error', async () => {
    expect(isContextFull(failure('{"error":{"message":"invalid model"}}'))).toBe(false);
    const { events } = await turn({ fails: failure('{"error":{"message":"invalid model"}}') });
    expect(errorOf(events)?.code).toBe('AI_PROVIDER_ERROR');
  });
});

it('leaves room for the answer, and asks a small model for a short one', () => {
  expect(outputCapOf(200_000, undefined, 8192)).toBe(8192);
  expect(outputCapOf(24_000, undefined, 8192)).toBe(2048);
  expect(outputCapOf(24_000, 20_000, 8192)).toBe(6000);
});
