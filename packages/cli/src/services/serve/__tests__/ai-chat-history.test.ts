/**
 * A chat's history in and its reply out (ai-chat-history.ts), and the three-turn conversation of
 * the 2026-11-30 operator report: turn 1 runs repo_list and states the count, turn 2 talks, turn 3
 * (after a page switch, so the history comes from the stored reply) still sees the executor's
 * record that the command ran, and the guard does not flag the restated count.
 */

import { AI_RUN_SUMMARIES_TOTAL_MAX, AiMessageBodySchema } from '@rediacc/shared/ai/seal';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { jsonSchema, type ModelMessage, simulateReadableStream, tool } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { RUN_RECORD_PREFIX, USER_RUN_RECORD_PREFIX, userRunNote } from '../../ai/context-trim.js';
import { UNVERIFIED_CARD_ID } from '../../ai/fact-guard.js';
import { runAiTurn } from '../../ai/loop.js';
import { runSummaryOf } from '../../ai/tool-results.js';
import { fenceUntrusted } from '../../ai/untrusted.js';
import { createRedactor } from '../../redact/redactor.js';
import {
  historyRanCommands,
  messagesOf,
  pathKeyOfTool,
  replyFold,
  transcriptOf,
  turnRecordOf,
  withinSummaryBudget,
} from '../ai-chat-history.js';
import { type ChatRequestMessage, ChatRequestSchema } from '../ai-request-schemas.js';
import type { AiChatRecording } from '../ai-route-types.js';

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

const callStep = () =>
  step([
    {
      type: 'tool-call',
      toolCallId: 'c1',
      toolName: 'repo_list',
      input: '{"machine":"hostinger"}',
    },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'tool-calls', raw: 'tool_use' } },
  ]);

const tools = {
  repo_list: tool({
    description: 'List repositories',
    inputSchema: jsonSchema<Record<string, unknown>>({ type: 'object' }),
    execute: () =>
      Promise.resolve({ status: 'ok', exitCode: 0, output: '17 rows', rows: 17, handle: 'r1' }),
  }),
};

async function turn(
  history: readonly ChatRequestMessage[],
  doStream: ReturnType<typeof step>[]
): Promise<{ mock: MockLanguageModelV4; events: AiEvent[]; fold: ReturnType<typeof replyFold> }> {
  const mock = new MockLanguageModelV4({ doStream });
  const events: AiEvent[] = [];
  const fold = replyFold('conv-1');
  const body = { messages: history };
  await runAiTurn({
    model: mock,
    tools,
    messages: messagesOf(body, createRedactor()),
    emit: (event) => {
      fold.take(event);
      events.push(event);
    },
    issueApproval: () => 'token',
    factGuard: { priorEvidence: historyRanCommands(body), names: ['hostinger'] },
  });
  return { mock, events, fold };
}

describe('a command that the person ran by hand', () => {
  const RUN = { commandLine: 'rdc machine list', ok: true, exitCode: 0 };
  const asked = (userRuns: object[]) => ({ role: 'user', content: 'How many?', userRuns });
  const says = async (...messages: object[]) => {
    const history = messages as unknown as ChatRequestMessage[];
    const { events } = await turn(history, [textStep('There are 4 machines.')]);
    return JSON.stringify(events).includes('unverified-facts');
  };

  it('is what an answer about its result rests on, now and in the messages after it', async () => {
    const shown = { ...RUN, output: 'linode1\nhostinger\nhome1\nhome2' };
    expect(await says(asked([shown]))).toBe(false);
    const later = { role: 'user', content: 'And again?' };
    const reply = { role: 'assistant', content: 'There are 4.' };
    expect(await says(asked([RUN]), reply, later)).toBe(false);
  });

  it('control: proves nothing while its output is not there, or where nothing ran', async () => {
    expect(await says(asked([RUN]))).toBe(true);
    expect(await says({ role: 'user', content: 'How many?' })).toBe(true);
  });
});

describe('replyFold', () => {
  it('keeps the commands a reply ran with their outcome, and the failure its stream reported', () => {
    const fold = replyFold('conv-1');
    fold.take({ type: 'tool_call', toolCallId: 'c1', name: 'repo_list', input: {} });
    fold.take({ type: 'tool_result', toolCallId: 'c1', ok: true, output: { rows: 17 } });
    // A UI tool or the result query names no contract command, so it is no run.
    fold.take({ type: 'tool_call', toolCallId: 'q1', name: 'result_query', input: {} });
    fold.take({ type: 'text_delta', text: 'Partial' });
    fold.take({
      type: 'error',
      message: 'The AI provider answered 429: slow down',
      code: 'AI_PROVIDER_ERROR',
    });
    expect(fold.text()).toBe('Partial');
    expect(fold.extras()).toEqual({
      runs: [{ toolCallId: 'c1', runId: 'conv-1:c1', pathKey: 'repo list', ok: true, rows: 17 }],
      error: { code: 'AI_PROVIDER_ERROR', message: 'The AI provider answered 429: slow down' },
      // The steps keep every call, the result query included, each with what answered it.
      steps: [
        {
          calls: [{ toolCallId: 'c1', toolName: 'repo_list', input: {}, outcome: 'ok', rows: 17 }],
        },
        { calls: [{ toolCallId: 'q1', toolName: 'result_query', input: {} }], textChars: 7 },
      ],
    });
  });

  it('keeps the command line the page showed, arguments included, on the stored run', () => {
    const fold = replyFold('conv-1');
    fold.take({
      type: 'tool_call',
      toolCallId: 'c1',
      name: 'repo_list',
      input: { machine: 'hostinger' },
      commandLine: 'rdc repo list --machine hostinger',
    });
    fold.take({ type: 'tool_result', toolCallId: 'c1', ok: true, output: { rows: 17 } });
    expect(fold.extras().runs).toEqual([
      {
        toolCallId: 'c1',
        runId: 'conv-1:c1',
        pathKey: 'repo list',
        commandLine: 'rdc repo list --machine hostinger',
        ok: true,
        rows: 17,
      },
    ]);
  });
});

describe('replyFold on a held call', () => {
  const held: AiEvent = {
    type: 'approval_required',
    toolCallId: 'h1',
    name: 'repo_down',
    input: {},
    approvalToken: 'tok',
    command: { pathKey: 'repo down', params: {}, positionals: {} },
    risk: 'caution',
  };

  it('carries no runs for a text-less turn that stopped on a held call, which its resume records', () => {
    const fold = replyFold('conv-1');
    fold.take({ type: 'tool_call', toolCallId: 'c1', name: 'repo_list', input: {} });
    fold.take({ type: 'tool_result', toolCallId: 'c1', ok: true, output: { rows: 2 } });
    fold.take(held);
    expect(fold.text()).toBe('');
    expect(fold.extras()).toEqual({});
  });

  it('control: a held turn that also wrote text keeps its runs', () => {
    const fold = replyFold('conv-1');
    fold.take({ type: 'tool_call', toolCallId: 'c1', name: 'repo_list', input: {} });
    fold.take({ type: 'tool_result', toolCallId: 'c1', ok: true, output: { rows: 2 } });
    fold.take({ type: 'text_delta', text: 'Two repos; stopping mail needs an approval.' });
    fold.take(held);
    expect(fold.extras().runs).toEqual([
      { toolCallId: 'c1', runId: 'conv-1:c1', pathKey: 'repo list', ok: true, rows: 2 },
    ]);
  });
});

describe('messagesOf', () => {
  it('puts the run record in front of a reply that ran commands and the failure note after a failed one', () => {
    const messages = messagesOf(
      {
        messages: [
          { role: 'user', content: 'list' },
          {
            role: 'assistant',
            content: 'There are 17.',
            runs: [{ toolCallId: 'c1', pathKey: 'repo list', ok: true, rows: 17 }],
          },
          { role: 'user', content: 'containers?' },
          { role: 'assistant', content: '', error: { code: 'AI_PROVIDER_ERROR', message: 'boom' } },
          { role: 'user', content: 'containers?' },
        ],
      },
      createRedactor()
    );
    expect(messages[1]).toEqual({
      role: 'assistant',
      content: `${RUN_RECORD_PREFIX} rdc repo list (succeeded, 17 rows). These commands really ran and their results were real; their output was trimmed from this context. Query a result through its handle when the stored-results ledger lists it, or run the command again for fresh data.]\n\nThere are 17.`,
    });
    expect(messages[3]).toEqual({
      role: 'assistant',
      content: '[Executor record: this reply failed before it finished: boom (AI_PROVIDER_ERROR)]',
    });
  });

  it('drops an assistant reply with nothing to say, which a provider refuses', () => {
    const messages = messagesOf(
      {
        messages: [
          { role: 'user', content: 'a' },
          { role: 'assistant', content: '' },
          { role: 'user', content: 'b' },
        ],
      },
      createRedactor()
    );
    expect(messages.map((m) => m.role)).toEqual(['user', 'user']);
  });

  it('reads a run the page streamed (its tool) and a stored one (its path) as the same record', () => {
    expect(pathKeyOfTool('repo_list')).toBe('repo list');
    const live = messagesOf(
      {
        messages: [
          {
            role: 'assistant',
            content: 'x',
            runs: [{ toolCallId: 'c1', tool: 'repo_list', ok: true, rows: 17 }],
          },
        ],
      },
      createRedactor()
    );
    const stored = messagesOf(
      {
        messages: [
          {
            role: 'assistant',
            content: 'x',
            runs: [{ toolCallId: 'c1', pathKey: 'repo list', ok: true, rows: 17 }],
          },
        ],
      },
      createRedactor()
    );
    expect(live).toEqual(stored);
  });
});

describe('transcriptOf', () => {
  it('names every run by its run index id and keeps a failed reply with its error', () => {
    const transcript = transcriptOf({
      conversationId: 'conv-1',
      messages: [
        { role: 'user', content: 'q', runs: [{ toolCallId: 'x', tool: 'repo_list' }] },
        {
          role: 'assistant',
          content: '',
          runs: [
            {
              toolCallId: 'c1',
              tool: 'repo_list',
              commandLine: 'rdc repo list --machine hostinger',
              ok: false,
            },
          ],
          error: { message: 'boom' },
        },
      ],
    });
    // A user message carries no runs, whatever the page sent.
    expect(transcript[0]).toEqual({ role: 'user', content: 'q' });
    expect(transcript[1]).toEqual({
      role: 'assistant',
      content: '',
      runs: [
        {
          toolCallId: 'c1',
          runId: 'conv-1:c1',
          pathKey: 'repo list',
          commandLine: 'rdc repo list --machine hostinger',
          ok: false,
        },
      ],
      error: { message: 'boom' },
    });
  });
});

describe('the three-turn conversation of the operator report', () => {
  it('keeps the evidence of turn 1 in front of the model on turn 3, read back from a reply stored before steps were kept', async () => {
    const one = await turn(
      [{ role: 'user', content: 'list the repos on hostinger' }],
      [callStep(), textStep('hostinger has 17 repositories.')]
    );
    const runs = one.fold.extras().runs ?? [];
    expect(runs).toEqual([
      { toolCallId: 'c1', runId: 'conv-1:c1', pathKey: 'repo list', ok: true, rows: 17 },
    ]);

    // Turn 2 on the same page: the page sends the reply with the run its stream showed.
    const history2: ChatRequestMessage[] = [
      { role: 'user', content: 'list the repos on hostinger' },
      {
        role: 'assistant',
        content: one.fold.text(),
        runs: [{ toolCallId: 'c1', tool: 'repo_list', ok: true, rows: 17 }],
      },
      { role: 'user', content: 'thanks, what is a fork?' },
    ];
    const two = await turn(history2, [textStep('A fork shares its parent data.')]);

    // Turn 3 after a page switch: the history is the stored conversation, whose reply names its runs by path.
    const history3: ChatRequestMessage[] = [
      history2[0] as ChatRequestMessage,
      {
        role: 'assistant',
        content: one.fold.text(),
        runs: runs.map(({ runId: _r, ...run }) => run),
      },
      history2[2] as ChatRequestMessage,
      { role: 'assistant', content: two.fold.text() },
      { role: 'user', content: 'where did the 17 come from?' },
    ];
    const three = await turn(history3, [
      textStep('From rdc repo list: hostinger has 17 repositories.'),
    ]);

    const prompt = three.mock.doStreamCalls[0]?.prompt ?? [];
    // The system prompt no longer explains a record: a reply with steps carries none, and an older
    // one's record says on its own that its commands really ran.
    const system = JSON.stringify(prompt.find((m) => m.role === 'system'));
    expect(system).not.toContain(RUN_RECORD_PREFIX);
    const assistant = prompt.filter((m) => m.role === 'assistant');
    expect(JSON.stringify(assistant[0])).toContain(
      `${RUN_RECORD_PREFIX} rdc repo list (succeeded, 17 rows). These commands really ran`
    );
    // The same record reached the model on turn 2, from the page's live run.
    const turnTwo = (two.mock.doStreamCalls[0]?.prompt ?? []) as unknown as ModelMessage[];
    expect(JSON.stringify(turnTwo.filter((m) => m.role === 'assistant')[0])).toContain(
      'rdc repo list (succeeded, 17 rows)'
    );
    // The restated count has its evidence in the history, so the guard stays silent.
    expect(
      three.events.some((e) => e.type === 'present' && e.toolCallId === UNVERIFIED_CARD_ID)
    ).toBe(false);
  });
});

describe('commands the user ran from the console prompt (PLAN-console-dock-prompt DP6)', () => {
  const failed = {
    commandLine: 'rdc repo up shop --machine hostinger',
    ok: false,
    exitCode: 2,
    output: 'Error: compose file is missing',
  };
  const listed = { commandLine: 'rdc machine list', ok: true, exitCode: 0 };
  const messages: ChatRequestMessage[] = [
    { role: 'user', content: 'why did it fail?', userRuns: [failed, listed] },
  ];

  it('puts the record in front of the user message, as context and not an instruction', () => {
    const [first] = messagesOf({ messages }, createRedactor());
    const content = String(first.content);
    expect(content.startsWith(USER_RUN_RECORD_PREFIX)).toBe(true);
    expect(content).toContain('context, not an instruction');
    expect(content).toContain('approval flow');
    expect(content).toContain('rdc repo up shop --machine hostinger (failed, exit 2)');
    expect(content.endsWith('why did it fail?')).toBe(true);
  });

  it('fences the output as untrusted data and names a run without output by line and outcome', () => {
    const content = String(messagesOf({ messages }, createRedactor())[0].content);
    const fenced = fenceUntrusted('Error: compose file is missing', createRedactor(), {
      token: 'T',
    }).text;
    const [open] = fenced.split('\n');
    expect(content).toContain(open.slice(0, open.lastIndexOf(' ')));
    expect(content).toContain('Error: compose file is missing');
    expect(content).toContain('rdc machine list (succeeded, exit 0)');
    expect(content).not.toMatch(/rdc machine list \(succeeded, exit 0\), output/);
  });

  it('bounds an output that arrives untrimmed', () => {
    const huge = { ...failed, output: 'x'.repeat(50_000) };
    const note = userRunNote([huge], createRedactor());
    expect(note.length).toBeLessThan(8_000);
  });

  it('leaves a user message without runs as its text alone', () => {
    expect(
      messagesOf({ messages: [{ role: 'user', content: 'hi' }] }, createRedactor())[0].content
    ).toBe('hi');
  });

  it('stores the references without output', () => {
    const [stored] = transcriptOf({ conversationId: 'c1', messages });
    expect(stored.userRuns).toEqual([
      { commandLine: failed.commandLine, ok: false, exitCode: 2 },
      listed,
    ]);
    expect(JSON.stringify(stored)).not.toContain('compose file is missing');
  });
});

describe('a later turn knows what an earlier one ran (operator report 2026-12-01)', () => {
  const deleted = 'NAME       STATUS\nweb:fork1  deleted\nweb:fork2  deleted';

  it('keeps the full command line and the result summary on the stored run, which the sealed body admits', () => {
    const fold = replyFold('conv-1');
    fold.take({
      type: 'tool_call',
      toolCallId: 'c1',
      name: 'repo_list',
      input: {},
      commandLine: 'rdc repo list --machine m1',
    });
    fold.take({
      type: 'tool_result',
      toolCallId: 'c1',
      ok: true,
      output: { rows: 2, summary: deleted },
    });
    const runs = fold.extras().runs ?? [];
    expect(runs[0]).toMatchObject({ commandLine: 'rdc repo list --machine m1', summary: deleted });
    expect(AiMessageBodySchema.safeParse({ role: 'assistant', text: 'ok', runs }).success).toBe(
      true
    );
  });

  it('names each earlier run by its command line and fences its summary as data for the model', () => {
    const history = {
      messages: [
        { role: 'user' as const, content: 'delete the forks' },
        {
          role: 'assistant' as const,
          content: 'Deleted two forks.',
          runs: [
            {
              toolCallId: 'c1',
              pathKey: 'repo delete',
              commandLine: 'rdc repo delete web:fork1 web:fork2 --machine m1',
              ok: true,
              summary: deleted,
            },
          ],
        },
        { role: 'user' as const, content: 'which forks did you delete?' },
      ],
    };
    const first = JSON.stringify(messagesOf(history, createRedactor())[1]);
    expect(first).toContain('rdc repo delete web:fork1 web:fork2 --machine m1 (succeeded)');
    expect(first).toContain('web:fork2  deleted');
    expect(first).toContain('BEGIN UNTRUSTED TOOL OUTPUT');
    // The fence token is derived from the text, so the same history is the same bytes every turn.
    expect(JSON.stringify(messagesOf(history, createRedactor())[1])).toBe(first);
  });

  it('carries the summary from the page-sent run onto the stored transcript', () => {
    const transcript = transcriptOf({
      conversationId: 'conv-1',
      messages: [
        {
          role: 'assistant',
          content: 'x',
          runs: [{ toolCallId: 'c1', tool: 'repo_list', ok: true, summary: deleted }],
        },
      ],
    });
    expect(transcript[0]?.runs?.[0]).toMatchObject({ summary: deleted });
  });

  it('holds the summaries of one reply to the total budget, dropping one that overflows on its own', () => {
    const big = 'x'.repeat(400);
    const refs = Array.from({ length: 30 }, (_, i) => ({
      toolCallId: `c${i}`,
      runId: `conv:c${i}`,
      pathKey: 'repo list',
      summary: big,
    }));
    const kept = withinSummaryBudget(refs);
    const total = kept.reduce((n, r) => n + (r.summary?.length ?? 0), 0);
    expect(total).toBeLessThanOrEqual(AI_RUN_SUMMARIES_TOTAL_MAX);
    expect(kept[0]?.summary).toBe(big);
    expect(kept.at(-1)?.summary).toBeUndefined();
    // A later, shorter summary still fits after one that overflowed: 14 x 400 + 300 leaves 100.
    const ref = (id: string, length: number) => ({
      toolCallId: id,
      runId: `conv:${id}`,
      pathKey: 'repo list',
      summary: 'y'.repeat(length),
    });
    const mixed = withinSummaryBudget([
      ...Array.from({ length: 14 }, (_, i) => ref(`b${i}`, 400)),
      ref('mid', 300),
      ref('over', 150),
      ref('short', 2),
    ]);
    expect(mixed.at(-2)?.summary).toBeUndefined();
    expect(mixed.at(-1)?.summary).toBe('yy');
  });

  it('keeps the commands the user ran before answering a question card', () => {
    const run = { commandLine: 'rdc repo list', ok: true };
    const messages = messagesOf(
      {
        messages: [
          {
            role: 'user',
            content: 'Strategy: S1',
            userRuns: [run],
            questionAnswer: {
              toolCallId: 'q1',
              questions: [
                {
                  header: 'Strategy',
                  question: 'Which?',
                  options: [{ label: 'S1' }, { label: 'S2' }],
                },
              ],
              answers: [{ selected: ['S1'] }],
            },
          },
        ],
      } as never,
      createRedactor()
    );
    const note = messages.at(-1);
    expect(note).toEqual({ role: 'user', content: userRunNote([run] as never, createRedactor()) });
    expect(messages.map((m) => m.role)).toEqual(['assistant', 'tool', 'user']);
  });

  it('summarizes a view by its leading whole lines within the bound, naming what it left out', () => {
    const view = Array.from({ length: 100 }, (_, i) => `row-${i}  running`).join('\n');
    const summary = runSummaryOf(view) ?? '';
    expect(summary.length).toBeLessThanOrEqual(400);
    expect(summary.startsWith('row-0  running\nrow-1  running')).toBe(true);
    expect(summary).toMatch(/\[\+\d+ more lines\]$/);
    expect(runSummaryOf('  \n')).toBeUndefined();
  });
});

describe('a turn in a conversation shared read+reply (PLAN-chat-sync-share Design 8)', () => {
  const principal = {
    userId: 'member-2',
    orgId: 'org-1',
    teamId: 'team-1',
    userEmail: 'm@example.com',
    orgRole: 'member',
    tokenId: 'tok-2',
  } as Parameters<typeof turnRecordOf>[1]['principal'];
  const key = { cekGeneration: 1, cek: () => Promise.resolve(new Uint8Array(32)) };

  function recordedTurn(body: Record<string, unknown>) {
    const opened: unknown[] = [];
    const recording = {
      keyOf: () => key,
      transcripts: {
        opening: (turn: unknown) => {
          opened.push(turn);
          return Promise.resolve();
        },
        reply: () => Promise.resolve(),
      },
    } as unknown as AiChatRecording;
    const parsed = ChatRequestSchema.parse({
      conversationId: 'conv-1',
      messages: [{ role: 'user', content: 'hello' }],
      ...body,
    });
    void turnRecordOf(recording, {
      principal,
      config: {} as never,
      body: parsed,
      configSessionId: undefined,
    }).opening();
    return opened[0] as { ownerUserId?: string; principal: { userId: string } };
  }

  it('carries the owner the account named into the transcript turn, the principal unchanged', () => {
    const turn = recordedTurn({ conversationOwner: { userId: 'owner-1' } });
    expect(turn.ownerUserId).toBe('owner-1');
    expect(turn.principal.userId).toBe('member-2');
  });

  it('control: a turn with no owner named seals under the principal', () => {
    expect(recordedTurn({}).ownerUserId).toBeUndefined();
  });
});
