/**
 * What a chat turn sends to Claude Opus 5.6 and Claude Sonnet 5.6, and how it reads their answers.
 *
 * Both models refuse with a 400: thinking turned off or given a budget, sampling parameters, a forced
 * tool choice, a prefilled reply, and a thinking block sent back after an edit to the tools, the
 * system prompt or an earlier message. The turn runs through the real provider adapter and the real
 * Anthropic SDK, so the bodies compared here are the bytes that leave.
 */

import type { Profile } from '@rediacc/shared/ai';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { WK_ANTHROPIC_API_BASE } from '@rediacc/shared/config/well-known.generated';
import { jsonSchema, tool } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import { askContextNote } from '../context-note.js';
import { runFeedbackDraft } from '../feedback-offer.js';
import { runAiTurn } from '../loop.js';
import { createProviderModel } from '../provider.js';

const MODELS = ['claude-opus-5-6', 'claude-sonnet-5-6'] as const;

type Body = Record<string, unknown> & {
  messages: { role: string; content: unknown }[];
};

const frame = (type: string, data: Record<string, unknown> = {}): string =>
  `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;

/** A thinking block as these models stream it by default: empty text, keepalive deltas, a signature. */
function thinkingFrames(index: number, signature: string): string[] {
  return [
    frame('content_block_start', {
      index,
      content_block: { type: 'thinking', thinking: '', signature: '' },
    }),
    frame('content_block_delta', { index, delta: { type: 'thinking_delta', thinking: '' } }),
    frame('ping'),
    frame('content_block_delta', { index, delta: { type: 'signature_delta', signature } }),
    frame('content_block_stop', { index }),
  ];
}

function answer(model: string, blocks: string[], stopReason: string): Response {
  const body = [
    frame('message_start', {
      message: {
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 1 },
      },
    }),
    ...blocks,
    frame('message_delta', {
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: { output_tokens: 5 },
    }),
    frame('message_stop'),
  ].join('');
  return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
}

function callAnswer(model: string, n: number): Response {
  return answer(
    model,
    [
      ...thinkingFrames(0, `sig-${n}`),
      frame('content_block_start', {
        index: 1,
        content_block: { type: 'tool_use', id: `toolu_${n}`, name: 'big', input: {} },
      }),
      frame('content_block_delta', {
        index: 1,
        delta: { type: 'input_json_delta', partial_json: `{"id":"${n}"}` },
      }),
      frame('content_block_stop', { index: 1 }),
    ],
    'tool_use'
  );
}

function textAnswer(model: string): Response {
  return answer(
    model,
    [
      ...thinkingFrames(0, 'sig-final'),
      frame('content_block_start', { index: 1, content_block: { type: 'text', text: '' } }),
      frame('content_block_delta', { index: 1, delta: { type: 'text_delta', text: 'Done.' } }),
      frame('content_block_stop', { index: 1 }),
    ],
    'end_turn'
  );
}

/** A tool whose result is large enough for the trim to clear it when no signed block follows. */
const TOOLS = {
  big: tool({
    description: 'A command with a large output.',
    inputSchema: jsonSchema<{ id: string }>({
      type: 'object',
      properties: { id: { type: 'string' } },
    }),
    execute: ({ id }) =>
      Promise.resolve({ status: 'ok', exitCode: 0, output: 'x'.repeat(2000), handle: id }),
  }),
};

async function turn(
  model: string,
  answers: Response[]
): Promise<{ sent: Body[]; events: AiEvent[] }> {
  const sent: Body[] = [];
  const events: AiEvent[] = [];
  const profile = {
    preset: 'anthropic',
    format: 'anthropic-messages',
    baseURL: WK_ANTHROPIC_API_BASE,
    key: 'sk-ant-mock',
    authScheme: 'x-api-key',
    model,
    capabilities: { tools: true, streaming: true, parallelToolCalls: true, vision: true },
  } as Profile;
  await runAiTurn({
    model: createProviderModel(profile, {
      secretNet: createRedactor(),
      fetch: (_input, init) => {
        sent.push(JSON.parse(String(init?.body)) as Body);
        const next = answers.shift();
        return next ? Promise.resolve(next) : Promise.reject(new Error('no answer left'));
      },
    }),
    tools: TOOLS,
    messages: [{ role: 'user', content: 'List the machines twice' }],
    effort: 'high',
    emit: (event) => events.push(event),
    issueApproval: () => 'tok',
  });
  return { sent, events };
}

describe.each(MODELS)('a chat turn on %s', (model) => {
  it('sends no parameter the model refuses', async () => {
    const { sent, events } = await turn(model, [textAnswer(model)]);
    expect(events.filter((e) => e.type === 'error')).toEqual([]);
    const [body] = sent;
    expect(body.model).toBe(model);
    expect(body.output_config).toEqual({ effort: 'high' });
    for (const refused of ['temperature', 'top_p', 'top_k', 'speed']) {
      expect(body).not.toHaveProperty(refused);
    }
    expect((body.thinking as { type?: string } | undefined)?.type ?? 'adaptive').toBe('adaptive');
    expect((body.tool_choice as { type?: string } | undefined)?.type ?? 'auto').toBe('auto');
    expect(JSON.stringify(body.tools)).not.toContain('"strict":true');
    expect(body.messages.at(-1)?.role).toBe('user');
  });

  it('only appends within a turn, with the empty thinking blocks sent back as they came', async () => {
    const { sent, events } = await turn(model, [
      callAnswer(model, 1),
      callAnswer(model, 2),
      textAnswer(model),
    ]);
    expect(events.filter((e) => e.type === 'error')).toEqual([]);
    expect(sent).toHaveLength(3);
    for (let i = 1; i < sent.length; i++) {
      const before = sent[i - 1];
      expect(sent[i].messages.slice(0, before.messages.length)).toEqual(before.messages);
      expect(sent[i].system).toEqual(before.system);
      expect(sent[i].tools).toEqual(before.tools);
      expect(sent[i].messages.at(-1)?.role).toBe('user');
    }
    const replies = sent[2].messages.filter((m) => m.role === 'assistant');
    expect(replies.map((m) => (m.content as unknown[])[0])).toEqual([
      { type: 'thinking', thinking: '', signature: 'sig-1' },
      { type: 'thinking', thinking: '', signature: 'sig-2' },
    ]);
  });

  it.each([
    ['refusal', 'content-filter'],
    ['max_tokens', 'length'],
  ])('ends the turn when the model stops with %s', async (stopReason, reason) => {
    const { events } = await turn(model, [answer(model, [], stopReason)]);
    expect(events.at(-1)).toEqual({ type: 'finish', reason });
  });
});

describe('a short call', () => {
  /** A mock that keeps what a short call asks for. */
  const mock = (modelId: string) =>
    new MockLanguageModelV4({
      provider: 'anthropic.messages',
      modelId,
      doGenerate: () => Promise.reject(new Error('seen')),
    });

  it.each([
    [
      'the context note',
      (model: MockLanguageModelV4) => askContextNote(model, { runs: [], refusals: [] }),
    ],
    [
      'a bug report',
      (model: MockLanguageModelV4) => runFeedbackDraft({} as Profile, {} as never, { model }),
    ],
  ])(
    '%s leaves room to think and asks for low effort, only where a model has it',
    async (_what, call) => {
      // Claude 5 thinks on every call, and the thinking counts toward the cap: at 800 the note came back empty.
      const claude = mock('claude-sonnet-5-6');
      await call(claude).catch(() => undefined);
      expect(claude.doGenerateCalls[0]?.maxOutputTokens).toBeGreaterThanOrEqual(2048);
      expect(claude.doGenerateCalls[0]?.providerOptions).toMatchObject({
        anthropic: { effort: 'low' },
      });
      const older = mock('claude-haiku-4-5');
      await call(older).catch(() => undefined);
      expect(older.doGenerateCalls[0]?.providerOptions ?? {}).toEqual({});
    }
  );
});

it('asks for low effort in the short try after a reply that thought until its limit', async () => {
  const { sent, events } = await turn('claude-sonnet-5-6', [
    answer('claude-sonnet-5-6', thinkingFrames(0, 'sig-1'), 'max_tokens'),
    textAnswer('claude-sonnet-5-6'),
  ]);
  expect(sent.map((body) => body.output_config)).toEqual([{ effort: 'high' }, { effort: 'low' }]);
  expect(events.at(-1)).toMatchObject({ type: 'finish', reason: 'stop' });
});

it("shows Anthropic's own reason when an organization under zero data retention picks Opus 5.6", async () => {
  const message =
    'In order to access this model, your organization or workspace must have data retention enabled.';
  const { sent, events } = await turn('claude-opus-5-6', [
    new Response(
      JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message } }),
      { status: 400, headers: { 'content-type': 'application/json' } }
    ),
  ]);
  expect(sent).toHaveLength(1);
  expect(events).toContainEqual({
    type: 'error',
    message: `The AI provider answered 400: ${message}`,
    code: 'AI_PROVIDER_ERROR',
  });
});
