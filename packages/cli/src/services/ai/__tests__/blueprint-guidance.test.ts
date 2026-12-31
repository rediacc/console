/** The rule for ready-made apps is in the prompt and names what exists, and the form it leads to keeps what is no target. */
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { BLUEPRINT_RULE } from '../blueprint-guidance.js';
import { formBlueprints } from '../form-blueprints.js';
import { ASK_FORM_TOOL, buildFormTool } from '../form-tool.js';
import { TEST_GATE } from '../guards/pipeline.js';
import { runAiTurn, SYSTEM_PROMPT } from '../loop.js';
import { type AiToolContext, type AiToolRun, buildAiTools } from '../tools.js';

afterEach(() => vi.restoreAllMocks());

describe('the rule for ready-made apps', () => {
  it('stands in the prompt, names a tool of the chat, and forbids setup files of its own', () => {
    expect(SYSTEM_PROMPT).toContain(BLUEPRINT_RULE);
    expect(listProxyTools().map(({ name }) => name)).toContain('blueprint_list');
    expect(BLUEPRINT_RULE).toMatch(/Never write a compose file, Dockerfile or docker command/);
  });
});

const PRINCIPAL = { orgId: 'o', teamId: null, userId: 'u', orgRole: 'owner' } as SessionPrincipal;
const CONFIG = {
  ...{ schemaVersion: 3, id: 'c', version: 1, state: {}, encryption: { mode: 'plaintext' } },
  resources: { machines: { m1: { ip: '10.0.0.1', user: 'root', port: 22 } } },
  policy: {
    version: 1,
    defaults: { commands: { allow: ['*'] }, allowGrandRepos: true },
  },
} as unknown as AiToolContext['config'];
const FORM_HOST = {
  ...{ principal: PRINCIPAL, config: CONFIG },
  ...({ askForOriginals: true, knowsAsks: true } as const),
};

const offersWordpress = () => {
  vi.spyOn(formBlueprints, 'offered').mockReturnValue(['wordpress']);
  vi.spyOn(formBlueprints, 'asksOf').mockImplementation((app) =>
    app === 'wordpress' ? [] : undefined
  );
};

const USAGE = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};
const calls = (toolCallId: string, toolName: string, input: unknown) => ({
  stream: simulateReadableStream({
    chunks: [
      { type: 'stream-start', warnings: [] },
      { type: 'tool-call', toolCallId, toolName, input: JSON.stringify(input) },
      { type: 'finish', usage: USAGE, finishReason: { unified: 'tool-calls', raw: 'tool_use' } },
    ] as never[],
  }),
});

describe('a turn that is asked for WordPress', () => {
  it('reads what the app needs and then puts its install on a form, which only the person sends', async () => {
    offersWordpress();
    const run = vi.fn(async (_request: AiToolRun) => ({
      result: { success: true, exitCode: 0, durationMs: 1 },
      stdout: '{"app":"wordpress","needs":"one domain"}',
      stderr: '',
    }));
    const values = { app: 'wordpress', machine: 'm1', repo: 'my-blog' };
    const model = new MockLanguageModelV4({
      doStream: [
        calls('c1', 'blueprint_show', { app: 'wordpress' }),
        calls('c2', ASK_FORM_TOOL, {
          title: 'WordPress',
          commands: [{ pathKey: 'blueprint install', values }],
        }),
      ],
    });
    const events: AiEvent[] = [];
    await runAiTurn({
      model,
      tools: {
        ...buildAiTools({
          ...{ principal: PRINCIPAL, config: CONFIG, gate: TEST_GATE },
          ...{ redactor: createRedactor(), run },
        }),
        ...buildFormTool(FORM_HOST),
      },
      messages: [{ role: 'user', content: 'install WordPress on m1' }],
      emit: (event) => events.push(event),
      ...{ issueApproval: () => 'token', issueForm: () => 'form-token' },
    });
    expect(events.filter(({ type }) => type === 'error')).toEqual([]);
    // One command ran, and it only reads: the install waits for the person.
    expect(run.mock.calls.map(([{ prepared }]) => prepared.entry.pathKey)).toEqual([
      'blueprint show',
    ]);
    expect(run.mock.calls[0]?.[0].prepared.argv).toContain('wordpress');
    expect(JSON.stringify(model.doStreamCalls[1]?.prompt)).toContain('one domain');
    const form = events.find((event) => event.type === 'form');
    expect(form).toMatchObject({ form: { commands: [{ pathKey: 'blueprint install' }] } });
    // The turn stops at the form: the model is asked twice, never a third time.
    expect(model.doStreamCalls).toHaveLength(2);
    const offered = (model.doStreamCalls[0]?.tools ?? []).map(({ name }) => name);
    expect(offered).toContain('blueprint_show');
    expect(offered).not.toContain('blueprint_install');
  });
});

describe('the form of an install', () => {
  it('empties a machine that the person did not name, and keeps the name of the new repository', async () => {
    offersWordpress();
    const { execute } = buildFormTool(FORM_HOST)[ASK_FORM_TOOL];
    const values = { app: 'wordpress', machine: 'm1', repo: 'my-blog' };
    const form = { title: 'Blog', commands: [{ pathKey: 'blueprint install', values }] };
    expect(await execute?.(form as never, {} as never)).toMatchObject({
      status: 'form_shown',
      emptied: [{ command: 0, field: 'machine' }],
    });
  });
});
