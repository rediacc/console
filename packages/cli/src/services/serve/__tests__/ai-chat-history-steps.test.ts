/**
 * The steps of an earlier reply in the next turn's history (operator report 2026-12-02: in the same chat the model disowned its own earlier steps after the next message).
 * Each reply is rebuilt as the assistant messages it wrote, its tool calls answered by their results, so a reply shown only as a card stays in the history, a refused or declined call is still named, a long thread is trimmed at whole turns, and two consecutive turns send the provider the same prefix.
 */

import { AiMessageBodySchema, foldReplyStep } from '@rediacc/shared/ai/seal';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { jsonSchema, type ModelMessage, simulateReadableStream, tool } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { runAiTurn } from '../../ai/loop.js';
import { uiTools } from '../../ai/ui-tools.js';
import { createRedactor } from '../../redact/redactor.js';
import {
  historyRanCommands,
  MODEL_MESSAGES_MAX,
  messagesOf,
  replyFold,
  transcriptOf,
  trimmedHistory,
} from '../ai-chat-history.js';
import { type ChatRequestMessage, ChatRequestSchema } from '../ai-request-schemas.js';

const USAGE = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

function step(chunks: unknown[]) {
  return {
    stream: simulateReadableStream({
      chunks: [{ type: 'stream-start', warnings: [] }, ...chunks] as never[],
    }),
  };
}

const textStep = (text: string) =>
  step([
    { type: 'text-start', id: 't' },
    { type: 'text-delta', id: 't', delta: text },
    { type: 'text-end', id: 't' },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'stop', raw: 'end_turn' } },
  ]);

const callStep = (toolName: string, input: unknown, toolCallId: string, text?: string) =>
  step([
    ...(text
      ? [
          { type: 'text-start', id: 't0' },
          { type: 'text-delta', id: 't0', delta: text },
          { type: 'text-end', id: 't0' },
        ]
      : []),
    { type: 'tool-call', toolCallId, toolName, input: JSON.stringify(input) },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'tool-calls', raw: 'tool_use' } },
  ]);

const tools = {
  repo_list: tool({
    description: 'List repositories',
    inputSchema: jsonSchema<Record<string, unknown>>({ type: 'object' }),
    execute: () =>
      Promise.resolve({
        status: 'ok',
        exitCode: 0,
        output: 'mail\nshop',
        rows: 2,
        handle: 'r1',
        summary: 'mail  running\nshop  stopped',
      }),
  }),
  repo_up: tool({
    description: 'Start a repository',
    inputSchema: jsonSchema<Record<string, unknown>>({ type: 'object' }),
    execute: () =>
      Promise.resolve({ status: 'refused', code: 'COMMAND_REJECTED', reason: 'no such repo' }),
  }),
};

/** One turn through the real loop; the page's message is folded from its events as runtime.ts folds them. */
async function turn(history: readonly ChatRequestMessage[], doStream: ReturnType<typeof step>[]) {
  const mock = new MockLanguageModelV4({ doStream });
  const events: AiEvent[] = [];
  const fold = replyFold('conv-1');
  await runAiTurn({
    model: mock,
    tools: { ...uiTools(), ...tools },
    messages: messagesOf({ messages: history }, createRedactor()),
    emit: (event) => {
      fold.take(event);
      events.push(event);
    },
    issueApproval: () => 'token',
  });
  // What the page sends back: its text and the steps folded from the same events.
  let text = '';
  let steps: ReturnType<typeof foldReplyStep> = [];
  for (const event of events) {
    if (event.type === 'text_delta') text += event.text;
    steps = foldReplyStep(steps, event);
  }
  const reply: ChatRequestMessage = { role: 'assistant', content: text, steps };
  const prompt = (mock.doStreamCalls[0]?.prompt ?? []) as unknown as ModelMessage[];
  return { reply, fold, events, prompt };
}

const toolMessage = (messages: readonly ModelMessage[]) =>
  messages.find((m) => m.role === 'tool') as Extract<ModelMessage, { role: 'tool' }> | undefined;

describe('an earlier reply that ran a command', () => {
  it('reads as an assistant tool-call followed by its result, matched by id', () => {
    const messages = messagesOf(
      {
        messages: [
          { role: 'user', content: 'list the repos' },
          {
            role: 'assistant',
            content: 'There are 2.',
            runs: [
              { toolCallId: 'c1', tool: 'repo_list', ok: true, rows: 2, summary: 'mail\nshop' },
            ],
            steps: [
              {
                calls: [
                  {
                    toolCallId: 'c1',
                    toolName: 'repo_list',
                    input: { machine: 'hostinger' },
                    outcome: 'ok',
                    rows: 2,
                    handle: 'r1',
                  },
                ],
              },
              { textChars: 12 },
            ],
          },
          { role: 'user', content: 'restart the first one' },
        ],
      },
      createRedactor()
    );
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant', 'user']);
    expect(messages[1]).toEqual({
      role: 'assistant',
      content: [
        {
          type: 'tool-call',
          toolCallId: 'c1',
          toolName: 'repo_list',
          input: { machine: 'hostinger' },
        },
      ],
    });
    const result = toolMessage(messages)?.content[0];
    expect(result).toMatchObject({ type: 'tool-result', toolCallId: 'c1', toolName: 'repo_list' });
    const said = JSON.stringify(result);
    // The handle dies with the executor's result store, so the replay never offers it.
    expect(said).not.toContain('handle r1');
    expect(said).toContain('only the first lines of its output were kept');
    expect(said).toContain('2 rows');
    expect(said).toContain('mail\\nshop');
    // No executor record line: the call itself is the evidence.
    expect(JSON.stringify(messages)).not.toContain('[Executor record: this reply ran');
    expect(messages[3]).toEqual({
      role: 'assistant',
      content: [{ type: 'text', text: 'There are 2.' }],
    });
  });

  it('masks a secret the model once wrote into a call input', () => {
    const messages = messagesOf(
      {
        messages: [
          {
            role: 'assistant',
            content: '',
            steps: [
              {
                calls: [
                  {
                    toolCallId: 'c1',
                    toolName: 'repo_list',
                    input: { machine: 'm1', password: 'hunter2' },
                    outcome: 'ok',
                  },
                ],
              },
            ],
          },
          { role: 'user', content: 'next' },
        ],
      },
      createRedactor()
    );
    expect(JSON.stringify(messages)).not.toContain('hunter2');
  });

  it('counts a step that ran a command as evidence for the unverified-facts guard', () => {
    const withOutcome = (outcome: 'ok' | 'refused') => ({
      messages: [
        {
          role: 'assistant' as const,
          content: '',
          steps: [{ calls: [{ toolCallId: 'c1', toolName: 'repo_list', outcome }] }],
        },
      ],
    });
    expect(historyRanCommands(withOutcome('ok'))).toBe(true);
    expect(historyRanCommands(withOutcome('refused'))).toBe(false);
  });
});

describe('a reply shown only as a card (probe B of the report)', () => {
  it('reaches the next turn with the card it showed, through the real loop', async () => {
    const card = { type: 'table', columns: ['name'], rows: [['mail'], ['shop']] };
    const one = await turn(
      [{ role: 'user', content: 'list the repos' }],
      [callStep('present', { card }, 'p1'), textStep('')]
    );
    expect(one.reply.content).toBe('');
    const history: ChatRequestMessage[] = [
      { role: 'user', content: 'list the repos' },
      one.reply,
      { role: 'user', content: 'restart the first one shown' },
    ];
    // The request the page sends parses, so the card-only reply is not dropped on the way in.
    expect(
      ChatRequestSchema.safeParse({ conversationId: 'conv-1', messages: history }).success
    ).toBe(true);
    const two = await turn(history, [textStep('Restarting mail.')]);
    const roles = two.prompt.filter((m) => m.role !== 'system').map((m) => m.role);
    expect(roles).toEqual(['user', 'assistant', 'tool', 'user']);
    expect(JSON.stringify(two.prompt)).toContain('"mail"');
  });
});

describe('a refused or declined call', () => {
  it('appears in the next turn history with how it ended', async () => {
    const one = await turn(
      [{ role: 'user', content: 'start web' }],
      [callStep('repo_up', { ref: 'web' }, 'u1', 'Starting web.'), textStep('It was refused.')]
    );
    const steps = one.reply.steps ?? [];
    expect(steps[0]?.calls?.[0]).toMatchObject({ outcome: 'refused', reason: 'no such repo' });
    const messages = messagesOf(
      {
        messages: [
          { role: 'user', content: 'start web' },
          one.reply,
          { role: 'user', content: 'why?' },
        ],
      },
      createRedactor()
    );
    const said = JSON.stringify(toolMessage(messages));
    expect(said).toContain('repo_up was refused before it ran: no such repo');
    expect(messages[1]).toMatchObject({
      role: 'assistant',
      content: [
        { type: 'text', text: 'Starting web.' },
        { type: 'tool-call', toolCallId: 'u1' },
      ],
    });
  });

  it('names a held call the user declined, and keeps only the run a resume made of a held call', () => {
    const held = (outcome: 'held' | 'rejected'): ChatRequestMessage => ({
      role: 'assistant',
      content: 'Stopping mail needs an approval.',
      steps: [
        {
          textChars: 32,
          calls: [{ toolCallId: 'h1', toolName: 'repo_down', input: { ref: 'mail' }, outcome }],
        },
      ],
    });
    const declined = messagesOf(
      {
        messages: [
          { role: 'user', content: 'stop mail' },
          held('rejected'),
          { role: 'user', content: 'ok' },
        ],
      },
      createRedactor()
    );
    expect(JSON.stringify(toolMessage(declined))).toContain(
      'The user declined repo_down at its approval, so it did not run'
    );
    const resumed = messagesOf(
      {
        messages: [
          { role: 'user', content: 'stop mail' },
          held('held'),
          { role: 'user', content: 'go' },
        ],
        resume: { calls: [{ toolCallId: 'h1', tool: 'repo_down', input: { ref: 'mail' } }] },
      },
      createRedactor()
    );
    expect(JSON.stringify(resumed)).not.toContain('"h1"');
    expect(resumed.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
  });
});

/** The tool call ids an assistant message makes. */
function callIdsOf(m: ModelMessage): string[] {
  if (m.role !== 'assistant' || typeof m.content === 'string') return [];
  return m.content.flatMap((p) => (p.type === 'tool-call' ? [p.toolCallId] : []));
}

/** The tool call ids a tool message answers. */
function resultIdsOf(m: ModelMessage): string[] {
  if (m.role !== 'tool') return [];
  return m.content.flatMap((p) => (p.type === 'tool-result' ? [p.toolCallId] : []));
}

describe('a long thread', () => {
  it('is trimmed oldest first at a user message, never between a call and its result', () => {
    const messages: ChatRequestMessage[] = [];
    for (let i = 0; i < 80; i++) {
      messages.push(
        { role: 'user', content: 'again' },
        {
          role: 'assistant',
          content: 'done',
          steps: [
            { calls: [{ toolCallId: `c${i}`, toolName: 'repo_list', input: {}, outcome: 'ok' }] },
            { textChars: 4 },
          ],
        }
      );
    }
    messages.push({ role: 'user', content: 'last' });
    // 241 messages exceed the old 200-message request cap; the request is no longer refused.
    expect(ChatRequestSchema.safeParse({ conversationId: 'c', messages }).success).toBe(true);
    const model = messagesOf({ messages }, createRedactor());
    expect(model.length).toBeLessThanOrEqual(MODEL_MESSAGES_MAX);
    expect(model[0]?.role).toBe('user');
    const calls = model.map(callIdsOf);
    const answered = model.map(resultIdsOf);
    for (const [index, ids] of calls.entries()) {
      if (ids.length > 0) expect(answered[index + 1]).toEqual(ids);
    }
    expect(calls.flat().length).toBeGreaterThan(0);
    expect(model.at(-1)).toEqual({ role: 'user', content: 'last' });
  });

  it('keeps the same cut for several turns, so the kept prefix stays cached', () => {
    const many = (n: number): ModelMessage[] =>
      Array.from({ length: n }, (_, i) => ({ role: 'user', content: `m${i}` }) as ModelMessage);
    const a = trimmedHistory(many(MODEL_MESSAGES_MAX + 3));
    const b = trimmedHistory(many(MODEL_MESSAGES_MAX + 9));
    expect(a[0]).toEqual(b[0]);
  });
});

describe('the prompt cache', () => {
  it('sends two consecutive turns a byte-identical prefix', async () => {
    const one = await turn(
      [{ role: 'user', content: 'list the repos' }],
      [
        callStep('repo_list', { machine: 'hostinger', token: 's3cret' }, 'c1', 'Listing.'),
        textStep('Two repos.'),
      ]
    );
    const history2: ChatRequestMessage[] = [
      { role: 'user', content: 'list the repos' },
      one.reply,
      { role: 'user', content: 'which one is stopped?' },
    ];
    const two = await turn(history2, [textStep('shop is stopped.')]);
    const history3: ChatRequestMessage[] = [
      ...history2,
      two.reply,
      { role: 'user', content: 'thanks' },
    ];
    const three = await turn(history3, [textStep('Glad to help.')]);
    // Everything turn 2 sent before its new user message is sent again by turn 3, byte for byte.
    const shared = two.prompt.length - 1;
    expect(JSON.stringify(three.prompt.slice(0, shared))).toBe(
      JSON.stringify(two.prompt.slice(0, shared))
    );
    expect(two.prompt.map((m) => m.role)).toEqual([
      'system',
      'user',
      'assistant',
      'tool',
      'assistant',
      'user',
    ]);
    expect(JSON.stringify(three.prompt)).not.toContain('s3cret');
    // The stored reply (the executor's fold) carries the same steps the page sends, and seals.
    const stored = one.fold.extras().steps;
    expect(stored).toEqual(
      transcriptOf({ conversationId: 'conv-1', messages: [one.reply] })[0]?.steps
    );
    expect(
      AiMessageBodySchema.safeParse({ role: 'assistant', text: one.reply.content, steps: stored })
        .success
    ).toBe(true);
  });
});
