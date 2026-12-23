/**
 * The 2026-11-30 hostinger session, replayed through a scripted provider (operator order
 * 2026-11-30, assistant context efficiency). The same five turns and the same tool calls run twice:
 * once the way the loop sent them before (whole outputs cut to a 16 KB head and tail, no memo, no
 * clearing, text-only history) and once through the current loop. The test measures the estimated
 * tokens each turn sends the provider and holds that the current path sends far fewer, while all 17
 * repositories stay reachable through the stored result's handle.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import {
  isStepCount,
  jsonSchema,
  type ModelMessage,
  simulateReadableStream,
  streamText,
  type ToolSet,
  tool,
} from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { ledgerOf } from '../context-trim.js';
import { TEST_GATE } from '../guards/pipeline.js';
import { runAiTurn } from '../loop.js';
import { ResultStore, resultScopeOf } from '../result-store.js';
import { estimateTokens } from '../result-view.js';
import { resultQueryTool, withTurnMemo } from '../tool-results.js';
import { buildAiTools } from '../tools.js';
import { fenceUntrusted, TOOL_OUTPUT_RULE } from '../untrusted.js';
import { HOSTINGER_REPOS, machineReposOutput, repoListOutput } from './fixtures/hostinger-repos.js';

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

function step(parts: StreamPart[]) {
  return {
    stream: simulateReadableStream({
      chunks: [{ type: 'stream-start', warnings: [] } as StreamPart, ...parts],
    }),
  };
}

let callCount = 0;
function callStep(toolName: string, input: Record<string, unknown>) {
  callCount += 1;
  return step([
    {
      type: 'tool-call',
      toolCallId: `c${callCount}`,
      toolName,
      input: JSON.stringify(input),
    },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'tool-calls', raw: 'tool_use' } },
  ]);
}

function textStep(text: string) {
  return step([
    { type: 'text-start', id: 't' },
    { type: 'text-delta', id: 't', delta: text },
    { type: 'text-end', id: 't' },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'stop', raw: 'end_turn' } },
  ]);
}

const MACHINE_REPOS = ['machine_repos', { name: 'hostinger' }] as const;
const REPO_LIST = ['repo_list', { machine: 'hostinger' }] as const;

/** The session's turns: the user's words, the calls the model made (chat.txt), and its reply. */
const TURNS: {
  user: string;
  calls: (readonly [string, Record<string, unknown>])[];
  reply: string;
}[] = [
  {
    user: 'List its repos',
    calls: [MACHINE_REPOS, REPO_LIST, REPO_LIST],
    reply: 'hostinger has 17 repositories.',
  },
  { user: 'why the output is cut?', calls: [MACHINE_REPOS], reply: 'The list is complete.' },
  {
    user: 'what are the skills that you can use?',
    calls: [],
    reply: 'Machines, repositories, backups.',
  },
  { user: 'yes', calls: [REPO_LIST], reply: 'These are the 17 repositories.' },
  {
    user: 'what did you execute to see them?',
    calls: [MACHINE_REPOS],
    reply: 'machine_repos on hostinger.',
  },
];

function outputOf(pathKey: string): string {
  return pathKey === 'repo list' ? repoListOutput() : machineReposOutput();
}

/**
 * Estimated tokens of the messages of every provider request of one turn. The system prompt has its own
 * budget (loop-prompt.test.ts): counted here, its rules would hide or fake a change in the results.
 */
function tokensSent(mock: MockLanguageModelV4): number {
  return mock.doStreamCalls.reduce(
    (sum, call) =>
      sum + estimateTokens(JSON.stringify(call.prompt.filter((m) => m.role !== 'system'))),
    0
  );
}

/** The tools as the loop offered them before: the whole output, fenced and cut to 16 KB. */
function legacyTools(): ToolSet {
  const tools: ToolSet = {};
  for (const entry of listProxyTools()) {
    tools[entry.name] = tool({
      description: entry.description,
      inputSchema: jsonSchema<Record<string, unknown>>(entry.inputSchema),
      execute: () =>
        Promise.resolve({
          status: 'ok',
          exitCode: 0,
          output: fenceUntrusted(outputOf(entry.command), createRedactor()).text,
        }),
    });
  }
  return tools;
}

const LEGACY_SYSTEM = [
  'You operate infrastructure for the user through the tools offered, which run CLI commands.',
  'Call a tool only when the request needs it, and keep answers short.',
  'Before several commands, call plan with the steps; for a table, a status or a choice, call present.',
  TOOL_OUTPUT_RULE,
].join(' ');

function scriptOf(turn: (typeof TURNS)[number]) {
  return [...turn.calls.map(([name, input]) => callStep(name, input)), textStep(turn.reply)];
}

async function replayLegacy(): Promise<number[]> {
  const history: ModelMessage[] = [];
  const perTurn: number[] = [];
  for (const turn of TURNS) {
    history.push({ role: 'user', content: turn.user });
    const mock = new MockLanguageModelV4({ doStream: scriptOf(turn) });
    const result = streamText({
      model: mock,
      system: LEGACY_SYSTEM,
      messages: [...history],
      tools: legacyTools(),
      stopWhen: [isStepCount(12)],
      maxRetries: 0,
    });
    // Drained for its requests. consumeStream swallows a stream error unless onError is passed, so a failed replay turn rethrows here instead of counting fewer requests (review 77c7373c.1).
    await result.consumeStream({
      onError: (error) => {
        throw error;
      },
    });
    perTurn.push(tokensSent(mock));
    history.push({ role: 'assistant', content: turn.reply });
  }
  return perTurn;
}

async function replayCurrent(
  store: ResultStore
): Promise<{ perTurn: number[]; runs: number; mocks: MockLanguageModelV4[] }> {
  const results = resultScopeOf(store, 'conv');
  const history: ModelMessage[] = [];
  const perTurn: number[] = [];
  const mocks: MockLanguageModelV4[] = [];
  let runs = 0;
  const run = (request: { prepared: { entry: { pathKey: string } } }): Promise<DispatchOutcome> => {
    runs += 1;
    return Promise.resolve({
      result: { success: true, exitCode: 0, durationMs: 1 },
      stdout: outputOf(request.prepared.entry.pathKey),
      stderr: '',
    });
  };
  for (const turn of TURNS) {
    history.push({ role: 'user', content: turn.user });
    const mock = new MockLanguageModelV4({ doStream: scriptOf(turn) });
    const tools = withTurnMemo(
      {
        ...resultQueryTool(results, createRedactor()),
        ...buildAiTools({
          principal: OWNER,
          config: CONFIG,
          run,
          results,
          gate: TEST_GATE,
          redactor: createRedactor(),
        }),
      },
      (name) => name === 'repo_list' || name === 'machine_repos',
      createRedactor()
    );
    const errors: string[] = [];
    await runAiTurn({
      model: mock,
      tools,
      messages: [...history],
      context: ledgerOf(results.list(), createRedactor()),
      emit: (event) => {
        if (event.type === 'error') errors.push(event.message);
      },
      issueApproval: () => 'tok',
    });
    expect(errors).toEqual([]);
    perTurn.push(tokensSent(mock));
    mocks.push(mock);
    history.push({ role: 'assistant', content: turn.reply });
  }
  return { perTurn, runs, mocks };
}

describe('the hostinger session replayed', () => {
  it('sends far fewer tokens per turn, runs a repeated read once, and keeps every repository reachable', async () => {
    const before = await replayLegacy();
    const store = new ResultStore();
    const { perTurn: after, runs } = await replayCurrent(store);
    const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
    // Turn one repeats repo_list with the same input: it runs once.
    expect(runs).toBe(TURNS.reduce((n, t) => n + t.calls.length, 0) - 1);
    // Every turn that carries a tool result sends under half of what it sent before; the session under a quarter.
    for (const [index, turn] of TURNS.entries()) {
      if (turn.calls.length > 0) expect(after[index]).toBeLessThan(before[index] / 2);
    }
    expect(sum(after)).toBeLessThan(sum(before) / 4);

    // All 17 repositories: in the first view the model read, and through the handle afterwards.
    const results = resultScopeOf(store, 'conv');
    const first = results.get('r1');
    expect(first?.rows).toBe(17);
    const { execute } = resultQueryTool(results, createRedactor()).result_query;
    const answer = (await execute?.({ handle: 'r2', select: ['name'] }, {
      toolCallId: 'q',
      messages: [],
    } as never)) as { output: string; rows: number };
    expect(answer.rows).toBe(17);
    for (const repo of HOSTINGER_REPOS)
      expect(answer.output).toMatch(new RegExp(`^${repo.name}$`, 'm'));
  });

  it('clears a consumed result from the later steps of a turn, keeping the newest whole', async () => {
    const { mocks } = await replayCurrent(new ResultStore());
    const third = JSON.stringify(mocks[0].doStreamCalls[2].prompt);
    expect(third).toContain('[result of machine_repos: ok, exit 0');
    expect(third).toContain('query it with result_query handle r1');
    expect(third).toContain('The command really ran');
    expect(third).toContain('handle: r2');
    expect(third).not.toContain('result_query handle r2]');
  });

  it('starts the text after a tool step on its own paragraph', async () => {
    const mock = new MockLanguageModelV4({
      doStream: [
        step([
          { type: 'text-start', id: 'a' },
          { type: 'text-delta', id: 'a', delta: 'Listing now.' },
          { type: 'text-end', id: 'a' },
          {
            type: 'tool-call',
            toolCallId: 'p1',
            toolName: 'plan',
            input: '{"steps":[{"title":"list"}]}',
          },
          {
            type: 'finish',
            usage: USAGE,
            finishReason: { unified: 'tool-calls', raw: 'tool_use' },
          },
        ]),
        textStep('Done.'),
      ],
    });
    let text = '';
    await runAiTurn({
      model: mock,
      tools: {},
      messages: [{ role: 'user', content: 'go' }],
      emit: (event) => {
        if (event.type === 'text_delta') text += event.text;
      },
      issueApproval: () => 'tok',
    });
    expect(text).toBe('Listing now.\n\nDone.');
  });

  it('tells the next turn which results already ran, so the model never disowns them', async () => {
    const store = new ResultStore();
    await replayCurrent(store);
    const ledger = ledgerOf(resultScopeOf(store, 'conv').list(), createRedactor());
    expect(ledger).toContain('r1\tmachine_repos name=hostinger\tok, 17 rows');
    expect(ledger).toContain('r2\trepo_list machine=hostinger\tok, 17 rows');
  });
});
