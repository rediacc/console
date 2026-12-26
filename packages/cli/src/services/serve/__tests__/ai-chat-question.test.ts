/**
 * The question card of the console AI (operator ruling 2026-12-01, worklist 8de41bed): the
 * `ask_user` UI tool's schema, the turn that stops on it, the answer that resumes the model as that
 * call's one result, and the stored reply and answer the recorder seals.
 */

import {
  AI_ASK_USER_TOOL,
  AiQuestionAnswerRecordSchema,
  AskUserInputSchema,
  questionAnswerText,
} from '@rediacc/shared/ai/question';
import { AiMessageBodySchema } from '@rediacc/shared/ai/seal';
import { AI_HELPER_TOOL_NAMES } from '@rediacc/shared/ai/suggestion';
import { type AiEvent, AiEventSchema } from '@rediacc/shared/cli-contract/wire';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { runAiTurn, SYSTEM_PROMPT } from '../../ai/loop.js';
import { ASK_USER_RULE, ASK_USER_TOOL, UI_TOOL_NAMES, uiEventOf } from '../../ai/ui-tools.js';
import { createRedactor } from '../../redact/redactor.js';
import { messagesOf, replyFold, transcriptOf } from '../ai-chat-history.js';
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

const askStep = (input: unknown, id = 'q1') =>
  step([
    { type: 'text-start', id: 't' },
    { type: 'text-delta', id: 't', delta: 'One decision first.' },
    { type: 'text-end', id: 't' },
    { type: 'tool-call', toolCallId: id, toolName: AI_ASK_USER_TOOL, input: JSON.stringify(input) },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'tool-calls', raw: 'tool_use' } },
  ]);

const textStep = (text: string) =>
  step([
    { type: 'text-start', id: 't' },
    { type: 'text-delta', id: 't', delta: text },
    { type: 'text-end', id: 't' },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'stop', raw: 'end_turn' } },
  ]);

const QUESTIONS = [
  {
    header: 'Target',
    question: 'Which fork should be deleted?',
    options: [
      { label: 'mail:old', description: 'Stopped since May', recommended: true },
      { label: 'mail:test' },
    ],
  },
  {
    header: 'Extras',
    question: 'What else should go?',
    options: [{ label: 'Backups' }, { label: 'Snapshots' }, { label: 'Logs' }],
    multiSelect: true,
  },
];

const ANSWERS = [{ selected: ['mail:old'] }, { selected: ['Backups', 'Logs'], other: 'the cache' }];

const noApproval = () => {
  throw new Error('a question never asks for an approval');
};

describe('the ask_user tool schema', () => {
  it('is a reserved UI tool and a helper the page never shows as a command', () => {
    expect(ASK_USER_TOOL).toBe('ask_user');
    expect(UI_TOOL_NAMES.has(ASK_USER_TOOL)).toBe(true);
    expect(AI_HELPER_TOOL_NAMES.has(ASK_USER_TOOL)).toBe(true);
    expect(listProxyTools().some((t) => t.name === ASK_USER_TOOL)).toBe(false);
  });

  it('takes one to four questions of two to four options each', () => {
    expect(AskUserInputSchema.safeParse({ questions: QUESTIONS }).success).toBe(true);
    const one = QUESTIONS[0];
    const cases = [
      { questions: [] },
      { questions: [one, one, one, one, one] },
      { questions: [{ ...one, options: [{ label: 'only' }] }] },
      { questions: [{ ...one, options: [1, 2, 3, 4, 5].map((n) => ({ label: `o${n}` })) }] },
      { questions: [{ ...one, options: [{ label: 'same' }, { label: 'same' }] }] },
      { questions: [{ ...one, header: '' }] },
      { questions: [{ ...one, extra: true }] },
    ];
    for (const input of cases) expect(AskUserInputSchema.safeParse(input).success).toBe(false);
  });

  it('turns a call into a question event that parses on the wire, and nothing for a bad input', () => {
    const event = uiEventOf({
      toolCallId: 'q1',
      toolName: ASK_USER_TOOL,
      input: { questions: QUESTIONS },
    });
    expect(event).toEqual({ type: 'question', toolCallId: 'q1', questions: QUESTIONS });
    expect(AiEventSchema.parse(event)).toEqual(event);
    expect(
      uiEventOf({ toolCallId: 'q2', toolName: ASK_USER_TOOL, input: { questions: [] } })
    ).toBeNull();
  });

  it('tells the model to ask with options, and always before a choice that can lose data', () => {
    expect(SYSTEM_PROMPT).toContain(ASK_USER_RULE);
    expect(ASK_USER_RULE).toMatch(/call ask_user/);
    expect(ASK_USER_RULE).toMatch(/always ask, never assume/);
    expect(ASK_USER_RULE).toMatch(/lose data/);
  });
});

describe('a turn that asks', () => {
  it('streams the question as its own event and ends after that step, the model not called again', async () => {
    const events: AiEvent[] = [];
    const mock = new MockLanguageModelV4({
      doStream: [askStep({ questions: QUESTIONS }), textStep('never streamed')],
    });
    await runAiTurn({
      model: mock,
      tools: {},
      messages: [{ role: 'user', content: 'clean up the old fork' }],
      emit: (event) => events.push(event),
      issueApproval: noApproval,
    });
    expect(mock.doStreamCalls).toHaveLength(1);
    const types = events.map((e) => e.type);
    expect(types).not.toContain('tool_call');
    expect(types).not.toContain('tool_result');
    expect(events.find((e) => e.type === 'question')).toEqual({
      type: 'question',
      toolCallId: 'q1',
      questions: QUESTIONS,
    });
    expect(events.at(-1)).toEqual({ type: 'finish', reason: 'tool-calls' });
  });

  it('control: a turn whose ask_user input does not parse goes on, so the model reads the failure', async () => {
    const events: AiEvent[] = [];
    const mock = new MockLanguageModelV4({
      doStream: [askStep({ questions: [] }), textStep('Asking in prose instead.')],
    });
    await runAiTurn({
      model: mock,
      tools: {},
      messages: [{ role: 'user', content: 'clean up' }],
      emit: (event) => events.push(event),
      issueApproval: noApproval,
    });
    expect(mock.doStreamCalls).toHaveLength(2);
    expect(events.some((e) => e.type === 'question')).toBe(false);
  });

  it('keeps the asked questions on the stored reply, which the sealed body admits', () => {
    const fold = replyFold('conv-1');
    fold.take({ type: 'text_delta', text: 'One decision first.' });
    fold.take({ type: 'question', toolCallId: 'q1', questions: QUESTIONS });
    const extras = fold.extras();
    expect(extras.question).toEqual({ toolCallId: 'q1', questions: QUESTIONS });
    expect(
      AiMessageBodySchema.safeParse({
        role: 'assistant',
        text: fold.text(),
        question: extras.question,
      }).success
    ).toBe(true);
  });
});

describe('the answer that resumes the model', () => {
  const record = { toolCallId: 'q1', questions: QUESTIONS, answers: ANSWERS };
  const history: ChatRequestMessage[] = [
    { role: 'user', content: 'clean up the old fork' },
    {
      role: 'assistant',
      content: 'One decision first.',
      question: { toolCallId: 'q1', questions: QUESTIONS },
    },
    { role: 'user', content: questionAnswerText(record), questionAnswer: record },
  ];

  it('is a chat request the executor parses', () => {
    const parsed = ChatRequestSchema.safeParse({ conversationId: 'conv-1', messages: history });
    expect(parsed.success).toBe(true);
  });

  it('says who answered only where the organization lets names be told', () => {
    // The author is what this service stores with the message; the model is told of nobody by it.
    const stored = { messages: history, author: { userId: 'u-2', name: 'Ayse' } };
    expect(JSON.stringify(messagesOf(stored, createRedactor()))).not.toMatch(/Ayse|answeredBy/);
    expect(JSON.stringify(messagesOf(stored, createRedactor(), 'Ayse'))).toContain(
      '"answeredBy":"Ayse"'
    );
  });

  it('reads as the ask_user call and one result holding every answer', () => {
    const messages = messagesOf({ messages: history }, createRedactor());
    expect(messages).toHaveLength(4);
    expect(messages[2]).toEqual({
      role: 'assistant',
      content: [
        {
          type: 'tool-call',
          toolCallId: 'q1',
          toolName: 'ask_user',
          input: { questions: QUESTIONS },
        },
      ],
    });
    expect(messages[3]).toEqual({
      role: 'tool',
      content: [
        {
          type: 'tool-result',
          toolCallId: 'q1',
          toolName: 'ask_user',
          output: {
            type: 'json',
            value: {
              status: 'answered',
              answers: [
                {
                  header: 'Target',
                  question: 'Which fork should be deleted?',
                  selected: ['mail:old'],
                },
                {
                  header: 'Extras',
                  question: 'What else should go?',
                  selected: ['Backups', 'Logs'],
                  other: 'the cache',
                },
              ],
            },
          },
        },
      ],
    });
  });

  it('resumes the turn: the model reads the result and goes on', async () => {
    const events: AiEvent[] = [];
    const mock = new MockLanguageModelV4({ doStream: [textStep('Deleting mail:old.')] });
    await runAiTurn({
      model: mock,
      tools: {},
      messages: messagesOf({ messages: history }, createRedactor()),
      emit: (event) => events.push(event),
      issueApproval: noApproval,
    });
    const prompt = JSON.stringify(mock.doStreamCalls[0]?.prompt);
    expect(prompt).toContain('"toolName":"ask_user"');
    expect(prompt).toContain('the cache');
    expect(
      events
        .filter((e) => e.type === 'text_delta')
        .map((e) => e.text)
        .join('')
    ).toBe('Deleting mail:old.');
  });

  it('notes a card the user wrote past, so the model knows its question went unanswered', () => {
    const messages = messagesOf(
      {
        messages: [history[0], history[1], { role: 'user', content: 'actually, keep both' }],
      },
      createRedactor()
    );
    expect(messages).toHaveLength(3);
    expect(String(messages[1]?.content)).toContain('replied in the next message instead');
    expect(messages[2]).toEqual({ role: 'user', content: 'actually, keep both' });
  });

  it('carries the question onto the stored reply and the answers onto the stored user message', () => {
    const transcript = transcriptOf({ conversationId: 'conv-1', messages: history });
    expect(transcript[1]?.question).toEqual({ toolCallId: 'q1', questions: QUESTIONS });
    expect(transcript[2]?.questionAnswer).toEqual(record);
    expect(
      AiMessageBodySchema.safeParse({
        role: 'user',
        text: transcript[2]?.content,
        questionAnswer: transcript[2]?.questionAnswer,
      }).success
    ).toBe(true);
  });

  it('refuses an answer that does not fit its questions', () => {
    const bad = [
      { ...record, answers: [ANSWERS[0]] },
      { ...record, answers: [{ selected: ['mail:old', 'mail:test'] }, ANSWERS[1]] },
      { ...record, answers: [{ selected: ['nope'] }, ANSWERS[1]] },
      { ...record, answers: [{ selected: [] }, ANSWERS[1]] },
      { ...record, answers: [{ selected: ['mail:old'], skipped: true }, ANSWERS[1]] },
    ];
    for (const answer of bad)
      expect(AiQuestionAnswerRecordSchema.safeParse(answer).success).toBe(false);
    expect(
      AiQuestionAnswerRecordSchema.safeParse({
        ...record,
        answers: [{ selected: [], skipped: true }, ANSWERS[1]],
      }).success
    ).toBe(true);
  });

  it('writes the answering text as one header line per question', () => {
    expect(questionAnswerText(record)).toBe('Target: mail:old\nExtras: Backups, Logs, the cache');
    expect(
      questionAnswerText({
        questions: QUESTIONS,
        answers: [{ selected: [], skipped: true }, ANSWERS[1]],
      })
    ).toBe('Target: skipped\nExtras: Backups, Logs, the cache');
  });
});
