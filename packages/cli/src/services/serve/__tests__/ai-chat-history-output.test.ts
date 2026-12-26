/**
 * A later turn reads what an earlier command printed after the executor's result store is gone
 * (operator report 2026-12-02: a follow-up turn on the bench portal retracted the earlier turn's
 * correct results as "made up", because the stored reply kept no output and the handle it named
 * had died with the sleeping executor).
 *
 * Turn one runs `repo list` through the real loop and tools; its reply is folded from the events
 * the way the executor stores it, sealed and opened again (the page's reload). Turn two runs on a
 * fresh, empty result store, and the prompt the provider receives still holds the command's output.
 */

import {
  AI_REPLY_CALL_OUTPUT_MAX_BYTES,
  type AiReplyStep,
  foldReplyStep,
  openAiMessage,
  sealAiMessage,
} from '@rediacc/shared/ai/seal';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { type ModelMessage, simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { ledgerOf } from '../../ai/context-trim.js';
import { TEST_GATE } from '../../ai/guards/pipeline.js';
import { runAiTurn } from '../../ai/loop.js';
import { ResultStore, resultScopeOf } from '../../ai/result-store.js';
import { buildAiTools } from '../../ai/tools.js';
import { createRedactor } from '../../redact/redactor.js';
import { messagesOf, replyFold } from '../ai-chat-history.js';
import type { DispatchOutcome } from '../command-dispatch.js';
import type { SessionPrincipal } from '../sessions.js';

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV4['doStream']>>['stream'] extends ReadableStream<infer P>
    ? P
    : never;

const USAGE = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

const OWNER: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};

const POLICY: PolicyDocument = { version: 1, defaults: { commands: { allow: ['*'] } } };

const CONFIG = {
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-0000000000cc',
  version: 1,
  resources: { machines: { hostinger: { ip: '10.1.1.1', user: 'root', port: 22 } } },
  encryption: { mode: 'plaintext' },
  policy: POLICY,
} as RdcConfig;

const PRINTED = 'container-xyz https://a.example';

function step(parts: StreamPart[]) {
  return {
    stream: simulateReadableStream({
      chunks: [{ type: 'stream-start', warnings: [] } as StreamPart, ...parts],
    }),
  };
}

const callStep = step([
  {
    type: 'tool-call',
    toolCallId: 'c1',
    toolName: 'repo_list',
    input: JSON.stringify({ machine: 'hostinger' }),
  },
  { type: 'finish', usage: USAGE, finishReason: { unified: 'tool-calls', raw: 'tool_use' } },
]);

function textStep(text: string) {
  return step([
    { type: 'text-start', id: 't' },
    { type: 'text-delta', id: 't', delta: text },
    { type: 'text-end', id: 't' },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'stop', raw: 'end_turn' } },
  ]);
}

const run = (): Promise<DispatchOutcome> =>
  Promise.resolve({
    result: { success: true, exitCode: 0, durationMs: 1 },
    stdout: `${PRINTED}\n`,
    stderr: '',
  });

/** One turn through the real loop and tools on `store`; the events it streamed and the prompt. */
async function turnOn(
  store: ResultStore,
  messages: ModelMessage[],
  doStream: ReturnType<typeof step>[]
) {
  const results = resultScopeOf(store, 'conv');
  const mock = new MockLanguageModelV4({ doStream });
  const events: AiEvent[] = [];
  await runAiTurn({
    model: mock,
    tools: buildAiTools({
      principal: OWNER,
      config: CONFIG,
      run,
      results,
      gate: TEST_GATE,
      redactor: createRedactor(),
    }),
    messages,
    context: ledgerOf(results.list(), createRedactor()),
    emit: (event) => events.push(event),
    issueApproval: () => 'tok',
  });
  const prompt = (mock.doStreamCalls.at(-1)?.prompt ?? []) as unknown as ModelMessage[];
  return { events, prompt };
}

const CTX = { orgId: 'org-1', userId: 'user-owner', conversationId: 'conv', cekGeneration: 1 };
const PLACE = { messageId: 'm2', parentId: 'm1', seq: 1 };
const KEY = new Uint8Array(32).fill(7);

describe('a later turn after the result store is gone', () => {
  it("still reads the earlier command's output, fenced as data, and never a dead handle", async () => {
    const first = await turnOn(
      new ResultStore(),
      [{ role: 'user', content: 'list the repos' }],
      [callStep, textStep('One repo: container-xyz.')]
    );
    const fold = replyFold('conv');
    let pageSteps: AiReplyStep[] = [];
    for (const event of first.events) {
      fold.take(event);
      pageSteps = foldReplyStep(pageSteps, event);
    }
    const extras = fold.extras();
    // The page's live fold and the executor's stored body keep the same output.
    expect(extras.steps?.[0]?.calls?.[0]?.output).toContain(PRINTED);
    expect(pageSteps[0]?.calls?.[0]?.output).toBe(extras.steps?.[0]?.calls?.[0]?.output);
    // Unfenced and without the handle line: the next turn fences it again.
    expect(extras.steps?.[0]?.calls?.[0]?.output).not.toMatch(/UNTRUSTED TOOL OUTPUT|^handle:/);

    // The reload: the stored body sealed and opened again.
    const sealed = await sealAiMessage(KEY, CTX, PLACE, {
      role: 'assistant',
      text: fold.text(),
      ...(extras.steps ? { steps: extras.steps } : {}),
    });
    const opened = await openAiMessage(KEY, CTX, PLACE, sealed);
    expect(opened.steps).toEqual(extras.steps);

    // Turn two on an empty store: the executor slept and its results are gone.
    const empty = new ResultStore();
    const history = messagesOf(
      {
        messages: [
          { role: 'user', content: 'list the repos' },
          {
            role: 'assistant',
            content: opened.text,
            ...(opened.steps ? { steps: opened.steps } : {}),
          },
          { role: 'user', content: 'which URL does it serve?' },
        ],
      },
      createRedactor()
    );
    const second = await turnOn(empty, history, [textStep('https://a.example')]);
    expect(empty.list('conv')).toEqual([]);
    const sent = JSON.stringify(second.prompt);
    expect(sent).toContain('container-xyz');
    expect(sent).toContain('https://a.example');
    // A short output was kept whole: the replay does not tell the model it was cut.
    expect(sent).toContain('its output as kept follows as data');
    expect(sent).not.toContain('truncated');
    expect(sent).toContain('BEGIN UNTRUSTED TOOL OUTPUT');
    const handle = first.events.flatMap((e) =>
      e.type === 'tool_result' ? [String((e.output as { handle?: unknown }).handle)] : []
    )[0];
    expect(handle).toBeTruthy();
    // The dead handle is offered in no form at all.
    expect(sent).not.toContain(String(handle));
  });

  it('says a ran call whose output was not kept really ran, and offers a rerun', () => {
    const history = messagesOf(
      {
        messages: [
          { role: 'user', content: 'list the repos' },
          {
            role: 'assistant',
            content: 'One repo.',
            steps: [
              {
                calls: [
                  {
                    toolCallId: 'c1',
                    toolName: 'repo_list',
                    input: {},
                    outcome: 'ok',
                    rows: 1,
                    handle: 'r9',
                  },
                ],
              },
              { textChars: 9 },
            ],
          },
          { role: 'user', content: 'and?' },
        ],
      },
      createRedactor()
    );
    const said = JSON.stringify(history);
    expect(said).toContain('output not retained. It really ran; run the command again');
    expect(said).not.toContain('r9');
  });

  it('says an output cut at the bound is partial, and a whole one is not', () => {
    const replay = (output: string) =>
      JSON.stringify(
        messagesOf(
          {
            messages: [
              { role: 'user', content: 'list' },
              {
                role: 'assistant',
                content: 'ok',
                steps: [
                  {
                    calls: [
                      { toolCallId: 'c1', toolName: 'repo_list', input: {}, outcome: 'ok', output },
                    ],
                  },
                  { textChars: 2 },
                ],
              },
              { role: 'user', content: 'and?' },
            ],
          },
          createRedactor()
        )
      );
    expect(replay('x'.repeat(AI_REPLY_CALL_OUTPUT_MAX_BYTES))).toContain(
      'partial output, truncated'
    );
    expect(replay('container-xyz https://a.example')).not.toContain('truncated');
    // The margin the comment states: 4 bytes under the bound still reads partial, 5 under reads whole.
    expect(replay('x'.repeat(AI_REPLY_CALL_OUTPUT_MAX_BYTES - 4))).toContain('partial output');
    expect(replay('x'.repeat(AI_REPLY_CALL_OUTPUT_MAX_BYTES - 5))).not.toContain('truncated');
  });
});
