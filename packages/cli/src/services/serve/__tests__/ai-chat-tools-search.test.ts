/**
 * The chat offers `search` beside `result_query` (CL7 of PLAN-sma-chat-loop): the served tool set holds
 * it, `describe_command` is gone, and a search streams as a helper read, never as a command.
 */
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { simulateReadableStream, type ToolSet } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { expect, it } from 'vitest';
import { runAiTurn } from '../../ai/loop.js';
import { SEARCH_TOOL } from '../../ai/search/tool.js';
import { createRedactor } from '../../redact/redactor.js';
import { type ChatToolHost, chatTools, commandLineOf } from '../ai-chat-tools.js';

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV4['doStream']>>['stream'] extends ReadableStream<infer P>
    ? P
    : never;

const USAGE = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

/** The served tool set of a chat that may do everything; no call here reaches a dispatcher. */
function served(): ToolSet {
  const host = {
    results: { list: () => [], get: () => undefined },
    session: { redactor: createRedactor(), handle: { scope: { readOnly: false } } },
    conversationId: 'c1',
  };
  return chatTools(host as unknown as ChatToolHost);
}

const step = (parts: StreamPart[]) => ({
  stream: simulateReadableStream({
    chunks: [{ type: 'stream-start', warnings: [] } as StreamPart, ...parts],
  }),
});

it('serves search beside result_query, under a name no command tool has', () => {
  const names = Object.keys(served());
  expect(names).toContain(SEARCH_TOOL);
  expect(names).toContain('result_query');
  expect(names).not.toContain('describe_command');
  expect(listProxyTools().some((t) => t.name === SEARCH_TOOL)).toBe(false);
});

it('streams a search as a helper read with no command line, and the model reads the hits', async () => {
  const input = { query: 'freeze a repo' };
  let calls = 0;
  const model = new MockLanguageModelV4({
    doStream: () => {
      calls += 1;
      const call: StreamPart[] = [
        {
          type: 'tool-call',
          toolCallId: 's1',
          toolName: SEARCH_TOOL,
          input: JSON.stringify(input),
        },
        { type: 'finish', usage: USAGE, finishReason: { unified: 'tool-calls', raw: 'tool_use' } },
      ];
      const done: StreamPart[] = [
        { type: 'finish', usage: USAGE, finishReason: { unified: 'stop', raw: 'end_turn' } },
      ];
      return Promise.resolve(step(calls === 1 ? call : done));
    },
  });
  const events: AiEvent[] = [];
  await runAiTurn({
    model,
    tools: served(),
    messages: [{ role: 'user', content: 'what is freezing a repo?' }],
    emit: (event) => events.push(event),
    issueApproval: () => 'tok',
    commandLineOf,
  });
  const shown = events.find((e) => e.type === 'tool_call');
  expect(shown).toEqual({ type: 'tool_call', toolCallId: 's1', name: SEARCH_TOOL, input });
  expect(events.some((e) => e.type === 'approval_required')).toBe(false);
  const read = JSON.stringify(model.doStreamCalls[1]?.prompt.at(-1));
  expect(read).toContain('rdc repo freeze');
  expect(read).toContain('handoff');
});

interface JsonFields {
  properties?: Record<string, unknown>;
  required?: string[];
}

/** The tools whose command text misleads the model or says too little (config-answer.ts). */
const SAID_FIRST: readonly string[] = [
  'repo_list',
  'machine_health',
  'machine_remove',
  'repo_delete',
  'repo_push',
] as const;

it('says that the chat lists all repositories without a machine, and changes few other texts', () => {
  const tools = served() as Record<string, { description?: string } | undefined>;
  for (const entry of listProxyTools()) {
    const shown = tools[entry.name]?.description;
    if (SAID_FIRST.includes(entry.name))
      expect(shown?.endsWith(` ${entry.description}`)).toBe(true);
    else expect(shown).toBe(entry.description);
  }
  expect(tools.repo_list?.description).toMatch(/Without a machine: every repository .* machine/);
  // The command itself still needs a machine, so its own text does not promise the overview.
  const own = listProxyTools().find((entry) => entry.name === 'repo_list')?.description ?? '';
  expect(own).not.toContain('Without a machine');
  expect(tools.repo_list?.description?.endsWith(own)).toBe(true);
});

it('offers no field that the chat refuses, and leaves out no other', () => {
  // backup_restore named `confirm`, the executor answered "has no --confirm option", and the model
  // thought about the contradiction until its reply was cut off (q094).
  const tools = served() as Record<string, { inputSchema: { jsonSchema: JsonFields } } | undefined>;
  const left = listProxyTools().flatMap((entry) => {
    const own = entry.inputSchema as JsonFields;
    const offered = tools[entry.name]?.inputSchema.jsonSchema;
    expect(offered?.required).toEqual(own.required);
    return Object.keys(own.properties ?? {})
      .filter((field) => !(field in (offered?.properties ?? {})))
      .map((field) => `${entry.name}.${field}`);
  });
  const pages = left.filter((field) => !field.endsWith('.confirm'));
  // config_audit_log keeps its `page`, which is an option of the command.
  expect(pages).toEqual(['job_logs.page', 'repo_logs.page']);
  expect(left).toContain('backup_restore.confirm');
});
